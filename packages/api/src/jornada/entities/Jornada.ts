import type { TipoRenda } from '@cliente/enums'
import { documentosDeRendaNaEntrada, MAXIMO_DE_DOCUMENTOS_NA_ENTRADA } from '@documento/objects'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { DomainErrors } from '@jornada/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

const TRANSICOES: Record<EstadoJornada, EstadoJornada[]> = {
	[EstadoJornada.CPF_INFORMADO]: [EstadoJornada.PODE_CONTINUAR, EstadoJornada.BLOQUEADO_CORRETOR],
	[EstadoJornada.PODE_CONTINUAR]: [EstadoJornada.DOCUMENTO_ENVIADO],
	[EstadoJornada.BLOQUEADO_CORRETOR]: [EstadoJornada.PODE_CONTINUAR],
	[EstadoJornada.DOCUMENTO_ENVIADO]: [EstadoJornada.FACE_CONFIRMADA, EstadoJornada.FACE_FALHOU],
	// a tentativa nova depois de uma recusa passa de novo pelo documento (frente 4)
	[EstadoJornada.FACE_FALHOU]: [EstadoJornada.FACE_CONFIRMADA, EstadoJornada.DOCUMENTO_ENVIADO],
	[EstadoJornada.FACE_CONFIRMADA]: [EstadoJornada.IDENTIDADE_CONFIRMADA],
	[EstadoJornada.IDENTIDADE_CONFIRMADA]: [EstadoJornada.TIPO_RENDA_ESCOLHIDO],
	// com a lista completa, a análise também sai daqui (plano da frente 4, P2)
	[EstadoJornada.TIPO_RENDA_ESCOLHIDO]: [EstadoJornada.DOCUMENTOS_PENDENTES, EstadoJornada.EM_ANALISE],
	[EstadoJornada.DOCUMENTOS_PENDENTES]: [EstadoJornada.DOCUMENTOS_PENDENTES, EstadoJornada.EM_ANALISE],
	// o documento de identidade devolvido refaz a identidade (frente 4, R4)
	[EstadoJornada.EM_ANALISE]: [
		EstadoJornada.APROVADA,
		EstadoJornada.PENDENTE,
		EstadoJornada.RECUSADA,
		EstadoJornada.PODE_CONTINUAR,
	],
	[EstadoJornada.APROVADA]: [EstadoJornada.CONTA_LIBERADA],
	[EstadoJornada.PENDENTE]: [EstadoJornada.DOCUMENTOS_PENDENTES],
	// o Gerente libera depois da conversa (frente 4, R3)
	[EstadoJornada.RECUSADA]: [EstadoJornada.APROVADA],
	[EstadoJornada.CONTA_LIBERADA]: [EstadoJornada.CONTA_CRIADA],
	[EstadoJornada.CONTA_CRIADA]: [],
}

// Três estados de transição nunca pousam aqui: FACE_CONFIRMADA, APROVADA, PENDENTE.
// Os métodos faceConfirmada(), preAprovacaoAprovada(), preAprovacaoPendente() e liberadaDepoisDaRecusa()
// passam por eles sem parar — cada um faz duas transições atômicas em uma chamada (o identidadeDecidida()
// da frente 4 também, pelo faceConfirmada()).
// A app mostra as telas (04G, 05H, 05I) como reação local ao seu próprio sucesso,
// não porque GET /jornada as retorna. A jornada registra onde o cliente parou de verdade,
// não qual tela pisca agora. Portanto, esses estados ficam em TELAS propositalmente:
// não remova as telas, nem divida as transições compostas para torná-las alcançáveis.
//
// Task 85 (reunião de 08/10): o cliente nunca fica parado esperando outra pessoa. Com a
// pré-aprovação em análise (EM_ANALISE) ou com o bloqueio do bureau de antes da task 58
// esperando o corretor (BLOQUEADO_CORRETOR), não há nada para ele fazer no onboarding, e a
// tela é a de explorar os imóveis, onde ele registra interesse. A 05G (em análise) e a 07
// (precisa avaliar) viram reação local do app — a 05G ao próprio envio dos documentos — e o
// `estado` do GET /jornada diz ao app o que mostrar como aviso. O catálogo e o interesse nunca
// olharam a jornada. A negociação segue com as travas dela, que esta mudança não toca: a jornada
// BLOQUEADO_CORRETOR não abre negociação (`exigirCreditoLiberado`), e a EM_ANALISE nunca travou
// a negociação — desde a task 65 a análise de crédito é etapa do processo.
const TELAS: Record<EstadoJornada, TelaId> = {
	[EstadoJornada.CPF_INFORMADO]: TelaId.ANALISANDO,
	[EstadoJornada.PODE_CONTINUAR]: TelaId.IDENTIDADE_INTRO,
	[EstadoJornada.BLOQUEADO_CORRETOR]: TelaId.EXPLORAR,
	// a captura do documento e do rosto é da identidade no celular (frente 4): parada aqui, a jornada volta à 04A
	[EstadoJornada.DOCUMENTO_ENVIADO]: TelaId.IDENTIDADE_INTRO,
	[EstadoJornada.FACE_FALHOU]: TelaId.FACE_NAO_DEU_CERTO,
	[EstadoJornada.FACE_CONFIRMADA]: TelaId.IDENTIDADE_CONFIRMADA,
	[EstadoJornada.IDENTIDADE_CONFIRMADA]: TelaId.PREAPROVACAO_INTRO,
	[EstadoJornada.TIPO_RENDA_ESCOLHIDO]: TelaId.DOCUMENTOS_CLT,
	[EstadoJornada.DOCUMENTOS_PENDENTES]: TelaId.DOCUMENTOS_CLT,
	[EstadoJornada.EM_ANALISE]: TelaId.EXPLORAR,
	[EstadoJornada.APROVADA]: TelaId.PREAPROVACAO_APROVADA,
	[EstadoJornada.PENDENTE]: TelaId.PREAPROVACAO_PENDENTE,
	// esperando a conversa com a corretora, o cliente vê os imóveis (task 85); a faixa do app diz o resto
	[EstadoJornada.RECUSADA]: TelaId.EXPLORAR,
	[EstadoJornada.CONTA_LIBERADA]: TelaId.CONTA_LIBERADA,
	[EstadoJornada.CONTA_CRIADA]: TelaId.EXPLORAR,
}

const ESPERAM_IDENTIDADE: ReadonlySet<EstadoJornada> = new Set([
	EstadoJornada.PODE_CONTINUAR,
	EstadoJornada.DOCUMENTO_ENVIADO,
	EstadoJornada.FACE_FALHOU,
])

export interface JornadaProps {
	id: string
	clienteId: string
	estado: EstadoJornada
	documentosEnviados: number
}

export class Jornada extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		private estadoAtual: EstadoJornada,
		private enviados: number,
	) {
		super(id)
	}

	static create({ clienteId }: { clienteId: string }): Jornada {
		return new Jornada(new Id(), new Id(clienteId), EstadoJornada.CPF_INFORMADO, 0)
	}

	/**
	 * Ressuscita do banco revalidando o que `create` e os métodos de transição garantem.
	 *
	 * Sem isto, uma linha corrompida entrava calada e só quebrava numa transição adiante,
	 * longe da causa. A renda não é mais da jornada: é do cliente (spec 2026-09-28).
	 */
	static restore(props: JornadaProps): Jornada {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('JORNADA_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(EstadoJornada).includes(props.estado)) {
			corromper('estado desconhecido', props.estado)
		}

		if (
			!Number.isInteger(props.documentosEnviados) ||
			props.documentosEnviados < 0 ||
			props.documentosEnviados > MAXIMO_DE_DOCUMENTOS_NA_ENTRADA
		) {
			corromper(`documentos enviados fora de 0..${MAXIMO_DE_DOCUMENTOS_NA_ENTRADA}`, props.documentosEnviados)
		}

		return new Jornada(new Id(props.id), new Id(props.clienteId), props.estado, props.documentosEnviados)
	}

	get estado(): EstadoJornada {
		return this.estadoAtual
	}

	get documentosEnviados(): number {
		return this.enviados
	}

	/** Quantos documentos de renda a entrada pede para esta renda (`documentosDeRendaNaEntrada`). */
	documentosExigidos(renda: TipoRenda | null): number {
		return documentosDeRendaNaEntrada(renda)
	}

	/**
	 * A tela de cada estado. Esperando outra pessoa, a tela é a de explorar os imóveis (task 85). Desde a frente 4, a
	 * lista de contracheques completa não leva mais ao explorar: o cliente ainda manda o comprovante e envia para a
	 * análise, na 05C → 05E → 05F, e quem diz o sub-passo ao app são os campos do `GET /jornada`.
	 */
	telaAtual(): TelaId {
		return TELAS[this.estadoAtual]
	}

	/** Os estados em que o cliente ainda confirma a identidade (04A–04H). */
	get aguardaIdentidade(): boolean {
		return ESPERAM_IDENTIDADE.has(this.estadoAtual)
	}

	/**
	 * Sem chamador desde a task 58 (o Serasa saiu do fluxo), como o `serasaBloqueou()`: ficam para
	 * quando o bureau voltar. O passo de crédito do app usa `liberadaSemConsulta()`.
	 *
	 * O estado de origem é checado explicitamente, espelhando `liberadaPeloCorretor()`.
	 *
	 * Desde que BLOQUEADO_CORRETOR ganhou PODE_CONTINUAR como destino, `transicionar()`
	 * sozinho deixaria a consulta ao Serasa desbloquear quem já foi bloqueado — um callback
	 * repetido ou atrasado destravaria a jornada sem lead, sem motivo e sem autor, que é
	 * exatamente o rastro que a liberação manual existe para garantir.
	 */
	serasaLiberou(): void {
		if (this.estadoAtual !== EstadoJornada.CPF_INFORMADO) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
		this.transicionar(EstadoJornada.PODE_CONTINUAR)
	}

	serasaBloqueou(): void {
		this.transicionar(EstadoJornada.BLOQUEADO_CORRETOR)
	}

	/**
	 * O corretor destravou a continuação na mão, com motivo obrigatório registrado no lead.
	 *
	 * Não existe caminho automático de volta do bloqueio: o Serasa não é consultado de novo.
	 * A decisão é de uma pessoa, e o rastro dela mora no agregado `Lead`.
	 *
	 * O estado de origem é checado explicitamente porque PODE_CONTINUAR também é destino
	 * de CPF_INFORMADO (via serasaLiberou()); sem essa checagem, transicionar() liberaria
	 * uma jornada que nunca foi bloqueada.
	 */
	liberadaPeloCorretor(): void {
		if (this.estadoAtual !== EstadoJornada.BLOQUEADO_CORRETOR) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
		this.transicionar(EstadoJornada.PODE_CONTINUAR)
	}

	/**
	 * A jornada segue sem a consulta de crédito: `CPF_INFORMADO` → `PODE_CONTINUAR`. Desde a task 58
	 * (o Serasa saiu do fluxo) é o passo de crédito do app (`AvaliarCreditoDaJornada`), e também a
	 * liberação do lead cuja jornada ficou em `CPF_INFORMADO` antes disso (`LiberarContinuacao`).
	 *
	 * Método à parte, e não `liberadaPeloCorretor()` aceitando mais uma origem: aquele é a volta de
	 * um bloqueio do bureau, este é seguir sem resposta dele — a auditoria registra a diferença.
	 */
	liberadaSemConsulta(): void {
		if (this.estadoAtual !== EstadoJornada.CPF_INFORMADO) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
		this.transicionar(EstadoJornada.PODE_CONTINUAR)
	}

	documentoEnviado(): void {
		this.transicionar(EstadoJornada.DOCUMENTO_ENVIADO)
	}

	faceFalhou(): void {
		this.transicionar(EstadoJornada.FACE_FALHOU)
	}

	faceConfirmada(): void {
		this.transicionar(EstadoJornada.FACE_CONFIRMADA)
		this.transicionar(EstadoJornada.IDENTIDADE_CONFIRMADA)
	}

	/**
	 * A decisão da identidade (frente 4, P10): o documento e o rosto chegam juntos, num envio só. Passa por
	 * `DOCUMENTO_ENVIADO` (a não ser que já esteja nele) e termina em `IDENTIDADE_CONFIRMADA` (pela transição dupla
	 * do `faceConfirmada`) ou em `FACE_FALHOU`. Quem chama salva uma vez.
	 */
	identidadeDecidida(confirmada: boolean): void {
		if (!this.aguardaIdentidade)
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA', { estado: this.estadoAtual })
		if (this.estadoAtual !== EstadoJornada.DOCUMENTO_ENVIADO) this.documentoEnviado()
		if (confirmada) this.faceConfirmada()
		else this.faceFalhou()
	}

	/**
	 * Só o passo. A renda é do cliente (`Cliente.declararRenda`), gravada na mesma transação por quem chama (spec
	 * `2026-09-28-documentos-em-duas-levas-design.md`). A renda que não pede documento na entrada passa direto a
	 * `DOCUMENTOS_PENDENTES` com a lista completa: transição dupla, salva uma vez. Foi o informal da task 29 (frente 2)
	 * até a 105, que pôs o extrato dele na primeira leva; hoje toda renda declarada pede algum.
	 */
	rendaInformada(renda: TipoRenda): void {
		this.transicionar(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		if (this.documentosExigidos(renda) === 0) this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
	}

	/** Só o passo da máquina: quem chama confere `cliente.renda` antes (`TIPO_RENDA_NAO_ESCOLHIDO`). */
	validarEnvioDeDocumentoDeRenda(): void {
		if (!TRANSICOES[this.estadoAtual].includes(EstadoJornada.DOCUMENTOS_PENDENTES)) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
	}

	/**
	 * Conta até o máximo da entrada, não até o exigido da renda de agora: o contracheque confirmado enquanto o
	 * Hub deixou a renda informal fica gravado, e conta quando ela volta a formal. O reenvio depois de uma
	 * devolução não passa do máximo.
	 */
	registrarDocumentoDeRenda(): void {
		this.validarEnvioDeDocumentoDeRenda()
		this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
		this.enviados = Math.min(this.enviados + 1, MAXIMO_DE_DOCUMENTOS_NA_ENTRADA)
	}

	/**
	 * Os documentos de renda e o comprovante de residência (frente 4, decisão 5). `rendaCompleta` é a conferência tipo
	 * a tipo da primeira leva (`primeiraLevaDoApp`): com o extrato na leva (task 105), o contador sozinho não sabe se o
	 * que chegou foi um contracheque a mais ou o extrato.
	 */
	enviarParaAnalise(renda: TipoRenda | null, comprovanteEnviado: boolean, rendaCompleta = true): void {
		if (this.enviados < this.documentosExigidos(renda) || !comprovanteEnviado || !rendaCompleta) {
			throw new BaseError<DomainErrors>('DOCUMENTOS_INCOMPLETOS')
		}
		this.transicionar(EstadoJornada.EM_ANALISE)
	}

	/** Só da análise: a liberação da recusada é a do Gerente (`liberadaDepoisDaRecusa`). */
	preAprovacaoAprovada(): void {
		if (this.estadoAtual !== EstadoJornada.EM_ANALISE) throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		this.transicionar(EstadoJornada.APROVADA)
		this.transicionar(EstadoJornada.CONTA_LIBERADA)
	}

	/**
	 * Algum documento da primeira leva voltou. Só os de renda devolvidos descontam (contracheque ou extrato): o
	 * comprovante não entra na contagem da jornada (frente 4).
	 */
	preAprovacaoPendente(rendaDevolvida: number): void {
		this.transicionar(EstadoJornada.PENDENTE)
		this.enviados = Math.max(this.enviados - rendaDevolvida, 0)
		this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
	}

	/**
	 * O documento de identidade voltou na revisão (frente 4, R4): o rosto foi comparado com ele, então a identidade
	 * recomeça numa tentativa nova. A renda (do cliente) e os outros documentos ficam.
	 */
	identidadeDevolvida(rendaDevolvida: number): void {
		if (this.estadoAtual !== EstadoJornada.EM_ANALISE) throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		this.enviados = Math.max(this.enviados - rendaDevolvida, 0)
		this.transicionar(EstadoJornada.PODE_CONTINUAR)
	}

	/** O Gerente libera a recusada depois da conversa (frente 4, R3). Transição dupla: salva uma vez. */
	liberadaDepoisDaRecusa(): void {
		if (this.estadoAtual !== EstadoJornada.RECUSADA) throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		this.transicionar(EstadoJornada.APROVADA)
		this.transicionar(EstadoJornada.CONTA_LIBERADA)
	}

	preAprovacaoRecusada(): void {
		this.transicionar(EstadoJornada.RECUSADA)
	}

	contaCriada(): void {
		this.transicionar(EstadoJornada.CONTA_CRIADA)
	}

	private transicionar(destino: EstadoJornada): void {
		if (!TRANSICOES[this.estadoAtual].includes(destino)) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
		this.estadoAtual = destino
	}
}
