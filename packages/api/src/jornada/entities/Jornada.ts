import { EstadoJornada, TelaId, TipoRenda } from '@jornada/enums'
import type { DomainErrors } from '@jornada/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

const DOCUMENTOS_EXIGIDOS = 4

const TRANSICOES: Record<EstadoJornada, EstadoJornada[]> = {
	[EstadoJornada.CPF_INFORMADO]: [EstadoJornada.PODE_CONTINUAR, EstadoJornada.BLOQUEADO_CORRETOR],
	[EstadoJornada.PODE_CONTINUAR]: [EstadoJornada.DOCUMENTO_ENVIADO],
	[EstadoJornada.BLOQUEADO_CORRETOR]: [EstadoJornada.PODE_CONTINUAR],
	[EstadoJornada.DOCUMENTO_ENVIADO]: [EstadoJornada.FACE_CONFIRMADA, EstadoJornada.FACE_FALHOU],
	[EstadoJornada.FACE_FALHOU]: [EstadoJornada.FACE_CONFIRMADA],
	[EstadoJornada.FACE_CONFIRMADA]: [EstadoJornada.IDENTIDADE_CONFIRMADA],
	[EstadoJornada.IDENTIDADE_CONFIRMADA]: [EstadoJornada.TIPO_RENDA_ESCOLHIDO],
	[EstadoJornada.TIPO_RENDA_ESCOLHIDO]: [EstadoJornada.DOCUMENTOS_PENDENTES],
	[EstadoJornada.DOCUMENTOS_PENDENTES]: [EstadoJornada.DOCUMENTOS_PENDENTES, EstadoJornada.EM_ANALISE],
	[EstadoJornada.EM_ANALISE]: [EstadoJornada.APROVADA, EstadoJornada.PENDENTE, EstadoJornada.RECUSADA],
	[EstadoJornada.APROVADA]: [EstadoJornada.CONTA_LIBERADA],
	[EstadoJornada.PENDENTE]: [EstadoJornada.DOCUMENTOS_PENDENTES],
	[EstadoJornada.RECUSADA]: [],
	[EstadoJornada.CONTA_LIBERADA]: [EstadoJornada.CONTA_CRIADA],
	[EstadoJornada.CONTA_CRIADA]: [],
}

// Três estados de transição nunca pousam aqui: FACE_CONFIRMADA, APROVADA, PENDENTE.
// Os métodos faceConfirmada(), preAprovacaoAprovada() e preAprovacaoPendente() passam
// por eles sem parar — cada um faz duas transições atômicas em uma chamada.
// A app mostra as telas (04G, 05H, 05I) como reação local ao seu próprio sucesso,
// não porque GET /jornada as retorna. A jornada registra onde o cliente parou de verdade,
// não qual tela pisca agora. Portanto, esses estados ficam em TELAS propositalmente:
// não remova as telas, nem divida as transições compostas para torná-las alcançáveis.
const TELAS: Record<EstadoJornada, TelaId> = {
	[EstadoJornada.CPF_INFORMADO]: TelaId.ANALISANDO,
	[EstadoJornada.PODE_CONTINUAR]: TelaId.IDENTIDADE_INTRO,
	[EstadoJornada.BLOQUEADO_CORRETOR]: TelaId.RESULTADO_PRECISA_AVALIAR,
	[EstadoJornada.DOCUMENTO_ENVIADO]: TelaId.FACE_PREPARANDO,
	[EstadoJornada.FACE_FALHOU]: TelaId.FACE_NAO_DEU_CERTO,
	[EstadoJornada.FACE_CONFIRMADA]: TelaId.IDENTIDADE_CONFIRMADA,
	[EstadoJornada.IDENTIDADE_CONFIRMADA]: TelaId.PREAPROVACAO_INTRO,
	[EstadoJornada.TIPO_RENDA_ESCOLHIDO]: TelaId.DOCUMENTOS_CLT,
	[EstadoJornada.DOCUMENTOS_PENDENTES]: TelaId.DOCUMENTOS_CLT,
	[EstadoJornada.EM_ANALISE]: TelaId.PREAPROVACAO_EM_ANALISE,
	[EstadoJornada.APROVADA]: TelaId.PREAPROVACAO_APROVADA,
	[EstadoJornada.PENDENTE]: TelaId.PREAPROVACAO_PENDENTE,
	[EstadoJornada.RECUSADA]: TelaId.PREAPROVACAO_RECUSADA,
	[EstadoJornada.CONTA_LIBERADA]: TelaId.CONTA_LIBERADA,
	[EstadoJornada.CONTA_CRIADA]: TelaId.EXPLORAR,
}

const TELAS_DE_DOCUMENTO: EstadoJornada[] = [
	EstadoJornada.TIPO_RENDA_ESCOLHIDO,
	EstadoJornada.DOCUMENTOS_PENDENTES,
]

// A renda é escolhida ao entrar em TIPO_RENDA_ESCOLHIDO e nunca é limpa depois. Logo,
// "tem renda" é exatamente "é alcançável a partir de TIPO_RENDA_ESCOLHIDO". Derivado de
// TRANSICOES em vez de escrito à mão: uma lista paralela sairia de sincronia na primeira
// transição nova, e a divergência só apareceria como linha recusada em produção.
const ESTADOS_COM_RENDA: ReadonlySet<EstadoJornada> = (() => {
	const alcancados = new Set<EstadoJornada>()
	const pendentes: EstadoJornada[] = [EstadoJornada.TIPO_RENDA_ESCOLHIDO]

	for (let atual = pendentes.pop(); atual !== undefined; atual = pendentes.pop()) {
		if (alcancados.has(atual)) continue
		alcancados.add(atual)
		pendentes.push(...TRANSICOES[atual])
	}

	return alcancados
})()

export interface JornadaProps {
	id: string
	clienteId: string
	estado: EstadoJornada
	tipoRenda: TipoRenda | null
	documentosEnviados: number
}

export class Jornada extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		private estadoAtual: EstadoJornada,
		private rendaEscolhida: TipoRenda | null,
		private enviados: number,
	) {
		super(id)
	}

	static create({ clienteId }: { clienteId: string }): Jornada {
		return new Jornada(new Id(), new Id(clienteId), EstadoJornada.CPF_INFORMADO, null, 0)
	}

	/**
	 * Ressuscita do banco revalidando o que `create` e os métodos de transição garantem.
	 *
	 * Sem isto, uma linha corrompida entrava calada e só quebrava numa transição adiante,
	 * longe da causa — ou pior, não quebrava: renda nula em estado de documento fazia
	 * `telaAtual()` mandar um autônomo para a lista de contracheques.
	 */
	static restore(props: JornadaProps): Jornada {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('JORNADA_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(EstadoJornada).includes(props.estado)) {
			corromper('estado desconhecido', props.estado)
		}

		if (props.tipoRenda !== null && !Object.values(TipoRenda).includes(props.tipoRenda)) {
			corromper('tipo de renda desconhecido', props.tipoRenda)
		}

		if (
			!Number.isInteger(props.documentosEnviados) ||
			props.documentosEnviados < 0 ||
			props.documentosEnviados > DOCUMENTOS_EXIGIDOS
		) {
			corromper(`documentos enviados fora de 0..${DOCUMENTOS_EXIGIDOS}`, props.documentosEnviados)
		}

		const deveTerRenda = ESTADOS_COM_RENDA.has(props.estado)
		if (deveTerRenda && props.tipoRenda === null) {
			corromper(`${props.estado} exige tipo de renda`, props.tipoRenda)
		}
		if (!deveTerRenda && props.tipoRenda !== null) {
			corromper(`${props.estado} não admite tipo de renda`, props.tipoRenda)
		}

		return new Jornada(
			new Id(props.id),
			new Id(props.clienteId),
			props.estado,
			props.tipoRenda,
			props.documentosEnviados,
		)
	}

	get estado(): EstadoJornada {
		return this.estadoAtual
	}

	get tipoRenda(): TipoRenda | null {
		return this.rendaEscolhida
	}

	get documentosEnviados(): number {
		return this.enviados
	}

	get documentosExigidos(): number {
		return DOCUMENTOS_EXIGIDOS
	}

	telaAtual(): TelaId {
		if (TELAS_DE_DOCUMENTO.includes(this.estadoAtual) && this.rendaEscolhida === TipoRenda.AUTONOMO) {
			return TelaId.DOCUMENTOS_AUTONOMO
		}
		return TELAS[this.estadoAtual]
	}

	/**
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
	 * O corretor destravou na mão um cliente cuja consulta de crédito nunca respondeu: o bureau
	 * falhou até o teto de tentativas, e a jornada ficou em `CPF_INFORMADO` sem ninguém para tirá-la
	 * de lá. Só a partir de `CPF_INFORMADO`, e só pelo `LiberarContinuacao`, que confere a consulta
	 * esgotada e exige o motivo no lead.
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

	escolherTipoRenda(tipo: TipoRenda): void {
		this.transicionar(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		this.rendaEscolhida = tipo
	}

	validarEnvioDeDocumentoDeRenda(): void {
		if (this.rendaEscolhida === null) {
			throw new BaseError<DomainErrors>('TIPO_RENDA_NAO_ESCOLHIDO')
		}
		if (!TRANSICOES[this.estadoAtual].includes(EstadoJornada.DOCUMENTOS_PENDENTES)) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
	}

	registrarDocumentoDeRenda(): void {
		this.validarEnvioDeDocumentoDeRenda()
		this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
		this.enviados = Math.min(this.enviados + 1, DOCUMENTOS_EXIGIDOS)
	}

	enviarParaAnalise(): void {
		if (this.enviados < DOCUMENTOS_EXIGIDOS) {
			throw new BaseError<DomainErrors>('DOCUMENTOS_INCOMPLETOS')
		}
		this.transicionar(EstadoJornada.EM_ANALISE)
	}

	preAprovacaoAprovada(): void {
		this.transicionar(EstadoJornada.APROVADA)
		this.transicionar(EstadoJornada.CONTA_LIBERADA)
	}

	preAprovacaoPendente(): void {
		this.transicionar(EstadoJornada.PENDENTE)
		this.enviados = Math.max(this.enviados - 1, 0)
		this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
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
