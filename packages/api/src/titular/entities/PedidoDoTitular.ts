import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import {
	type CampoCorrigivel,
	type CanalPedido,
	CanalResposta,
	ENVIO_ESQUECIDO_MS,
	EnvioResposta,
	ESTADOS_FINAIS,
	ESTADOS_PAUSAVEIS,
	EstadoPedido,
	GUARDA_DA_COPIA_DIAS,
	type MeioConfirmacao,
	MotivoRecusa,
	PRAZO_EM_DIAS,
	TipoEventoPedido,
	TipoPedido,
	VALIDADE_DO_LINK_HORAS,
} from '@titular/enums'
import type { DomainErrors } from '@titular/errors'

const HORA_MS = 60 * 60 * 1000
const DIA_MS = 24 * HORA_MS

export interface PedidoDoTitularProps {
	id: string
	/** O titular: um cliente **ou** um lead da captura sem cliente (task 75), nunca os dois. */
	clienteId: string | null
	/** O lead da página de captura, que ainda não tem CPF nem cliente (task 75). Ausente vale nulo. */
	leadId?: string | null
	tipo: TipoPedido
	estado: EstadoPedido
	canal: CanalPedido
	descricao: string
	recebidoEm: Date
	venceEm: Date
	meioConfirmacao: MeioConfirmacao | null
	pausadoEm: Date | null
	estadoAntesDaPausa: EstadoPedido | null
	motivoRecusa: MotivoRecusa | null
	respostaEmail: EnvioResposta | null
	respostaCanal: CanalResposta | null
	registradoPor: string
	encerradoEm: Date | null
	/** A cópia viva do pedido `COPIA` (entrega 2); nula antes de gerar e depois que a rotina apaga. */
	copia: CopiaDoPedido | null
	/**
	 * Quando o titular, um lead sem cliente, foi apagado (D-35). Só o pedido encerrado fica assim, sem cliente nem lead: é a
	 * prova de que a DW respondeu. Ausente vale nulo.
	 */
	titularApagadoEm?: Date | null
}

/** As chaves da cópia no bucket de cópias. A URL assinada nunca entra aqui. */
export interface CopiaDoPedido {
	chavePdf: string
	chaveZip: string
	geradaEm: Date
	expiraEm: Date
}

/** O que `registrarCopia` recebe: as chaves e só contagens — nada do conteúdo. */
export interface CopiaGerada {
	chavePdf: string
	chaveZip: string
	secoes: number
	/** Os documentos que entraram no `.zip`. */
	arquivos: number
	/** Os que não entraram (sumidos do storage, protegidos, corrompidos): o PDF lista quais. */
	faltaram: number
	bytes: number
}

/** De quem é o pedido (task 75): um cliente, ou o lead da página de captura que ainda não tem cliente. */
export type TitularDoPedido = { tipo: 'CLIENTE' | 'LEAD'; id: string }

export type NovoPedido = Pick<
	PedidoDoTitularProps,
	'tipo' | 'canal' | 'descricao' | 'recebidoEm' | 'registradoPor'
> & {
	/** Um dos dois: o cliente, ou o lead da captura sem cliente (task 75). */
	clienteId?: string | null
	leadId?: string | null
}

/** Uma linha do histórico, ainda não gravada. O repositório insere e chama `marcarEventosGravados`. */
export interface EventoNovo {
	readonly id: string
	readonly tipo: TipoEventoPedido
	readonly autorId: string | null
	readonly texto: string | null
	readonly dados: Record<string, unknown>
	readonly em: Date
}

/** Como a resposta chega ao titular: `canal` nulo é e-mail; preenchido, o titular não tem e-mail. */
export interface EntregaDaResposta {
	canal: CanalResposta | null
}

/**
 * O pedido do titular dos dados (LGPD): cópia, correção, eliminação ou "com quem compartilhamos".
 *
 * Guarda o estado, o prazo e o histórico. Corrigir o cadastro e mandar o e-mail são trabalho do
 * usecase — são outro agregado e efeito externo.
 *
 * Cada transição recebe `agora`, como `AcessoAoDocumento`: o prazo é o que esta entidade existe
 * para contar, e o teste dele não pode depender do relógio da máquina.
 */
export class PedidoDoTitular extends AggregateRoot {
	private eventos: EventoNovo[] = []

	private constructor(
		id: Id,
		private cliente: Id | null,
		private lead: Id | null,
		readonly tipo: TipoPedido,
		readonly canal: CanalPedido,
		readonly descricao: string,
		readonly recebidoEm: Date,
		readonly registradoPor: Id,
		private estadoAtual: EstadoPedido,
		private vence: Date,
		private meio: MeioConfirmacao | null,
		private pausado: Date | null,
		private estadoGuardado: EstadoPedido | null,
		private motivo: MotivoRecusa | null,
		private envio: EnvioResposta | null,
		private canalDaResposta: CanalResposta | null,
		private encerrado: Date | null,
		private copiaAtual: CopiaDoPedido | null,
		private apagadoEm: Date | null = null,
	) {
		super(id)
	}

	static registrar(novo: NovoPedido, agora = new Date()): PedidoDoTitular {
		if (novo.recebidoEm.getTime() > agora.getTime()) {
			throw new BaseError<DomainErrors>('RECEBIDO_EM_NO_FUTURO', { recebidoEm: novo.recebidoEm })
		}
		exigirTexto(novo.descricao)
		if (!umTitular(novo.clienteId ?? null, novo.leadId ?? null)) {
			throw new BaseError<DomainErrors>('PEDIDO_SEM_TITULAR')
		}

		const pedido = PedidoDoTitular.restore({
			...novo,
			clienteId: novo.clienteId ?? null,
			leadId: novo.leadId ?? null,
			id: new Id().value,
			estado: EstadoPedido.RECEBIDO,
			venceEm: new Date(novo.recebidoEm.getTime() + PRAZO_EM_DIAS * DIA_MS),
			meioConfirmacao: null,
			pausadoEm: null,
			estadoAntesDaPausa: null,
			motivoRecusa: null,
			respostaEmail: null,
			respostaCanal: null,
			encerradoEm: null,
			copia: null,
		})
		pedido.anotar(TipoEventoPedido.RECEBIDO, novo.registradoPor, agora)
		return pedido
	}

	/**
	 * Ressuscita do banco revalidando o que as transições garantem — as mesmas regras dos CHECKs de
	 * `pedido_titular`. `registrar` passa por aqui de propósito: a forma válida é uma só.
	 */
	static restore(props: PedidoDoTitularProps): PedidoDoTitular {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('PEDIDO_CORROMPIDO', { id: props.id, motivo, valor })
		}
		const pausado = props.estado === EstadoPedido.AGUARDANDO_TITULAR
		if (pausado !== (props.pausadoEm !== null && props.estadoAntesDaPausa !== null)) {
			corromper('pausa exige data e estado de origem, e só existe em AGUARDANDO_TITULAR', props.pausadoEm)
		}
		if (props.estadoAntesDaPausa !== null && !ESTADOS_PAUSAVEIS.has(props.estadoAntesDaPausa)) {
			corromper('a pausa só guarda estado aberto', props.estadoAntesDaPausa)
		}
		if ((props.estado === EstadoPedido.RECUSADO) !== (props.motivoRecusa !== null)) {
			corromper('recusa exige motivo, e só a recusa tem motivo', props.motivoRecusa)
		}
		const final = ESTADOS_FINAIS.has(props.estado)
		if (final !== (props.encerradoEm !== null && props.respostaEmail !== null)) {
			corromper('pedido encerrado exige data e estado do envio', props.estado)
		}
		if ((props.respostaEmail === EnvioResposta.SEM_EMAIL) !== (props.respostaCanal !== null)) {
			corromper('resposta sem e-mail exige o canal da entrega', props.respostaCanal)
		}
		const semIdentidadeValida =
			props.estado === EstadoPedido.RECEBIDO ||
			(pausado && props.estadoAntesDaPausa === EstadoPedido.RECEBIDO) ||
			props.motivoRecusa === MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA
		if (props.meioConfirmacao === null && !semIdentidadeValida) {
			corromper('estado exige identidade confirmada', props.estado)
		}
		if (props.copia !== null && props.tipo !== TipoPedido.COPIA) {
			corromper('só pedido de cópia tem cópia', props.tipo)
		}
		const leadId = props.leadId ?? null
		const titularApagadoEm = props.titularApagadoEm ?? null
		if (titularApagadoEm === null && !umTitular(props.clienteId, leadId)) {
			corromper('o titular é um cliente ou um lead, nunca os dois', { clienteId: props.clienteId, leadId })
		}
		if (titularApagadoEm !== null && (props.clienteId !== null || leadId !== null || !final)) {
			corromper('só o pedido encerrado fica sem titular depois de apagado', { estado: props.estado })
		}

		return new PedidoDoTitular(
			new Id(props.id),
			props.clienteId ? new Id(props.clienteId) : null,
			leadId ? new Id(leadId) : null,
			props.tipo,
			props.canal,
			props.descricao,
			props.recebidoEm,
			new Id(props.registradoPor),
			props.estado,
			props.venceEm,
			props.meioConfirmacao,
			props.pausadoEm,
			props.estadoAntesDaPausa,
			props.motivoRecusa,
			props.respostaEmail,
			props.respostaCanal,
			props.encerradoEm,
			props.copia,
			titularApagadoEm,
		)
	}

	props(): PedidoDoTitularProps {
		return {
			id: this.id.value,
			clienteId: this.cliente?.value ?? null,
			leadId: this.lead?.value ?? null,
			tipo: this.tipo,
			estado: this.estadoAtual,
			canal: this.canal,
			descricao: this.descricao,
			recebidoEm: this.recebidoEm,
			venceEm: this.vence,
			meioConfirmacao: this.meio,
			pausadoEm: this.pausado,
			estadoAntesDaPausa: this.estadoGuardado,
			motivoRecusa: this.motivo,
			respostaEmail: this.envio,
			respostaCanal: this.canalDaResposta,
			registradoPor: this.registradoPor.value,
			encerradoEm: this.encerrado,
			copia: this.copiaAtual,
			titularApagadoEm: this.apagadoEm,
		}
	}

	/** O cliente titular; nulo quando o titular é um lead da captura (task 75). */
	get clienteId(): Id | null {
		return this.cliente
	}

	/** O lead da captura titular (task 75); nulo quando o titular é um cliente. */
	get leadId(): Id | null {
		return this.lead
	}

	/** Quando o titular, um lead sem cliente, foi apagado (D-35); nulo enquanto ele existe. */
	get titularApagadoEm(): Date | null {
		return this.apagadoEm
	}

	/** O titular numa referência só: é o que a cópia dos dados lê. O apagado (D-35) não tem mais o que ler. */
	get titular(): TitularDoPedido {
		if (this.apagadoEm) throw new BaseError<DomainErrors>('TITULAR_APAGADO', { id: this.id.value })
		return this.cliente
			? { tipo: 'CLIENTE', id: this.cliente.value }
			: { tipo: 'LEAD', id: (this.lead as Id).value }
	}

	/**
	 * O lead da captura ganhou cliente (`VincularLeadAoCliente`, task 75): o pedido segue a pessoa, que agora
	 * está no cliente. Não é um passo do atendimento — o prazo e o histórico ficam como estavam; a trilha do
	 * vínculo está no evento `vincular_lead` da auditoria.
	 */
	passarAoCliente(clienteId: string): void {
		if (!this.lead) throw new BaseError<DomainErrors>('PEDIDO_SEM_TITULAR', { id: this.id.value })
		this.cliente = new Id(clienteId)
		this.lead = null
	}

	get estado(): EstadoPedido {
		return this.estadoAtual
	}

	get venceEm(): Date {
		return this.vence
	}

	get meioConfirmacao(): MeioConfirmacao | null {
		return this.meio
	}

	get pausadoEm(): Date | null {
		return this.pausado
	}

	get motivoRecusa(): MotivoRecusa | null {
		return this.motivo
	}

	get respostaEmail(): EnvioResposta | null {
		return this.envio
	}

	get respostaCanal(): CanalResposta | null {
		return this.canalDaResposta
	}

	get encerradoEm(): Date | null {
		return this.encerrado
	}

	get prazoPausado(): boolean {
		return this.estadoAtual === EstadoPedido.AGUARDANDO_TITULAR
	}

	get eventosNovos(): readonly EventoNovo[] {
		return this.eventos
	}

	marcarEventosGravados(): void {
		this.eventos = []
	}

	confirmarIdentidade(meio: MeioConfirmacao, autorId: string, agora = new Date()): void {
		this.exigir([EstadoPedido.RECEBIDO])
		this.meio = meio
		this.estadoAtual = EstadoPedido.IDENTIDADE_CONFIRMADA
		this.anotar(TipoEventoPedido.IDENTIDADE_CONFIRMADA, autorId, agora, null, { meio })
	}

	iniciarAnalise(autorId: string, agora = new Date()): void {
		this.exigir([EstadoPedido.IDENTIDADE_CONFIRMADA])
		this.estadoAtual = EstadoPedido.EM_ANALISE
		this.anotar(TipoEventoPedido.ANALISE_INICIADA, autorId, agora)
	}

	/** O prazo para enquanto a DW espera o titular (P.O., 3.2). `texto` diz o que se espera dele. */
	pausar(texto: string, autorId: string, agora = new Date()): void {
		this.exigir([...ESTADOS_PAUSAVEIS])
		exigirTexto(texto)
		this.estadoGuardado = this.estadoAtual
		this.pausado = agora
		this.estadoAtual = EstadoPedido.AGUARDANDO_TITULAR
		this.anotar(TipoEventoPedido.PAUSADO, autorId, agora, texto)
	}

	/** Volta ao estado de onde pausou, e o vencimento anda o tempo exato em que o pedido ficou parado. */
	retomar(autorId: string, agora = new Date()): void {
		this.exigir([EstadoPedido.AGUARDANDO_TITULAR])
		const parado = Math.max(0, agora.getTime() - (this.pausado as Date).getTime())
		this.vence = new Date(this.vence.getTime() + parado)
		this.estadoAtual = this.estadoGuardado as EstadoPedido
		this.encerrarPausa()
		this.anotar(TipoEventoPedido.RETOMADO, autorId, agora)
	}

	comentar(texto: string, autorId: string, agora = new Date()): void {
		exigirTexto(texto)
		this.anotar(TipoEventoPedido.COMENTARIO, autorId, agora, texto)
	}

	/**
	 * Pedido de correção, em análise. Público para o usecase conferir **antes** de mexer no cadastro,
	 * que é outro agregado.
	 */
	exigirCorrecaoEmAnalise(): void {
		if (this.tipo !== TipoPedido.CORRECAO) {
			throw new BaseError<DomainErrors>('CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO', {
				id: this.id.value,
				tipo: this.tipo,
			})
		}
		this.exigir([EstadoPedido.EM_ANALISE])
	}

	/** Só os nomes dos campos: o valor antigo numa tabela imutável seria dado que ninguém apaga depois. */
	registrarCorrecao(campos: readonly CampoCorrigivel[], autorId: string, agora = new Date()): void {
		this.exigirCorrecaoEmAnalise()
		this.anotar(TipoEventoPedido.DADOS_CORRIGIDOS, autorId, agora, null, { campos: [...campos] })
	}

	/**
	 * Quem foi avisado de fato, com o papel — é o que a A16 escreve ("Correspondente e corretor
	 * avisados"). Sem destinatário não há evento: o histórico não diz que avisou ninguém.
	 */
	registrarAviso(
		avisados: readonly { id: string; papel: string }[],
		autorId: string,
		agora = new Date(),
	): void {
		if (avisados.length === 0) return
		this.anotar(TipoEventoPedido.AVISO_ENVIADO, autorId, agora, null, {
			avisados: avisados.map(({ id, papel }) => ({ id, papel })),
		})
	}

	responder(texto: string, entrega: EntregaDaResposta, autorId: string, agora = new Date()): void {
		this.exigir([EstadoPedido.EM_ANALISE])
		exigirTexto(texto)
		/** A resposta de um pedido de cópia leva os links: sem cópia viva, não há o que entregar. */
		if (this.tipo === TipoPedido.COPIA) this.exigirCopiaViva(agora)
		this.encerrar(EstadoPedido.RESPONDIDO, entrega, agora)
		this.anotar(TipoEventoPedido.RESPONDIDO, autorId, agora, texto)
	}

	/**
	 * De `IDENTIDADE_CONFIRMADA` ou `EM_ANALISE`, por qualquer motivo. De `RECEBIDO`, ou da pausa que
	 * começou em `RECEBIDO`, só por `IDENTIDADE_NAO_CONFIRMADA`: é o titular que não provou quem é, ou
	 * que sumiu enquanto a DW esperava a prova. Pausado depois da identidade confirmada, não recusa:
	 * retoma-se e recusa pelo motivo real. Recusar da pausa encerra a pausa; o vencimento não anda mais.
	 */
	recusar(
		motivo: MotivoRecusa,
		complemento: string,
		texto: string,
		entrega: EntregaDaResposta,
		autorId: string,
		agora = new Date(),
	): { chavePdf: string; chaveZip: string } | null {
		this.exigir([
			EstadoPedido.RECEBIDO,
			EstadoPedido.IDENTIDADE_CONFIRMADA,
			EstadoPedido.EM_ANALISE,
			EstadoPedido.AGUARDANDO_TITULAR,
		])
		/**
		 * Pausado depois de a identidade estar confirmada, a recusa não sai da pausa: quem atende
		 * retoma e recusa pelo motivo real. O atalho da pausa é só o do titular que sumiu antes de
		 * provar quem é (decisão da review do #63, 24/09).
		 */
		if (this.prazoPausado && this.estadoGuardado !== EstadoPedido.RECEBIDO) {
			throw new BaseError<DomainErrors>('PEDIDO_EM_ESTADO_INVALIDO', {
				id: this.id.value,
				estado: this.estadoAtual,
				pausadoDe: this.estadoGuardado,
			})
		}
		if (this.meio === null && motivo !== MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA) {
			throw new BaseError<DomainErrors>('RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO', { id: this.id.value, motivo })
		}
		exigirTexto(texto)
		exigirTexto(complemento)
		this.encerrarPausa()
		this.motivo = motivo
		this.encerrar(EstadoPedido.RECUSADO, entrega, agora)
		this.anotar(TipoEventoPedido.RECUSADO, autorId, agora, texto, { motivo, complemento })
		/**
		 * Pedido de cópia recusado não guarda a cópia: sem ela, nenhum link se assina depois da
		 * recusa. Devolve as chaves para o usecase apagar do bucket depois do commit.
		 */
		const descartada = this.copiaAtual
			? { chavePdf: this.copiaAtual.chavePdf, chaveZip: this.copiaAtual.chaveZip }
			: null
		this.copiaAtual = null
		return descartada
	}

	/** O resultado do e-mail, depois do commit. Não gera evento: o histórico já tem a resposta. */
	registrarEnvio(resultado: EnvioResposta.ENVIADO | EnvioResposta.FALHOU): void {
		if (this.envio !== EnvioResposta.PENDENTE) {
			throw new BaseError<DomainErrors>('PEDIDO_EM_ESTADO_INVALIDO', { id: this.id.value, envio: this.envio })
		}
		this.envio = resultado
	}

	/** O envio ficou `PENDENTE` além de `ENVIO_ESQUECIDO_MS` — ninguém mais vai concluí-lo. */
	envioEsquecido(agora = new Date()): boolean {
		return (
			this.envio === EnvioResposta.PENDENTE &&
			this.encerrado !== null &&
			agora.getTime() - this.encerrado.getTime() >= ENVIO_ESQUECIDO_MS
		)
	}

	registrarReenvio(autorId: string, agora = new Date()): void {
		if (this.envio !== EnvioResposta.FALHOU && !this.envioEsquecido(agora)) {
			throw new BaseError<DomainErrors>('REENVIO_SEM_FALHA', { id: this.id.value, envio: this.envio })
		}
		this.envio = EnvioResposta.PENDENTE
		this.anotar(TipoEventoPedido.RESPOSTA_REENVIADA, autorId, agora)
	}

	/**
	 * A cópia existe, mas não aguenta um link inteiro: já venceu, ou vence antes de
	 * `VALIDADE_DO_LINK_HORAS`. Assinar assim daria um link mais curto que o prometido, ou apontando
	 * para um arquivo que a rotina vai apagar — então quem assina gera a cópia de novo antes (review
	 * do Codex no #67). Sem cópia nenhuma é outra coisa: `COPIA_NAO_GERADA`, e ninguém gera por tabela.
	 */
	copiaPrecisaRenovar(agora = new Date()): boolean {
		if (!this.copiaAtual) return false
		return this.copiaAtual.expiraEm.getTime() - agora.getTime() < VALIDADE_DO_LINK_HORAS * HORA_MS
	}

	/** A cópia que ainda vale em `agora`; a vencida conta como nenhuma, mesmo antes de a rotina apagar. */
	copiaViva(agora = new Date()): CopiaDoPedido | null {
		if (!this.copiaAtual) return null
		return this.copiaAtual.expiraEm.getTime() > agora.getTime() ? { ...this.copiaAtual } : null
	}

	exigirCopiaViva(agora = new Date()): CopiaDoPedido {
		if (this.tipo !== TipoPedido.COPIA) {
			throw new BaseError<DomainErrors>('COPIA_EM_PEDIDO_DE_OUTRO_TIPO', {
				id: this.id.value,
				tipo: this.tipo,
			})
		}
		const viva = this.copiaViva(agora)
		if (viva) return viva
		throw new BaseError<DomainErrors>(this.copiaAtual ? 'COPIA_EXPIRADA' : 'COPIA_NAO_GERADA', {
			id: this.id.value,
		})
	}

	/**
	 * Registra a cópia gerada (entrega 2): em análise, ou já respondido quando a anterior expirou —
	 * é o caminho do reenvio depois dos 7 dias. Devolve as chaves da cópia que ela substitui, para o
	 * usecase apagar do bucket; o histórico guarda só contagens, nunca conteúdo.
	 */
	registrarCopia(
		gerada: CopiaGerada,
		autorId: string,
		agora = new Date(),
	): { chavePdf: string; chaveZip: string } | null {
		this.exigirQuePodeGerarCopia(agora)
		const substituida = this.copiaAtual
			? { chavePdf: this.copiaAtual.chavePdf, chaveZip: this.copiaAtual.chaveZip }
			: null
		this.copiaAtual = {
			chavePdf: gerada.chavePdf,
			chaveZip: gerada.chaveZip,
			geradaEm: agora,
			expiraEm: new Date(agora.getTime() + GUARDA_DA_COPIA_DIAS * DIA_MS),
		}
		this.anotar(TipoEventoPedido.COPIA_GERADA, autorId, agora, null, {
			secoes: gerada.secoes,
			arquivos: gerada.arquivos,
			faltaram: gerada.faltaram,
			bytes: gerada.bytes,
		})
		return substituida
	}

	/**
	 * A mesma regra de `registrarCopia`, para o usecase recusar **antes** de ler, carimbar e subir
	 * tudo — gerar é o passo caro, e descobrir o estado inválido só no fim desperdiçaria o trabalho.
	 */
	exigirQuePodeGerarCopia(agora = new Date()): void {
		if (this.tipo !== TipoPedido.COPIA) {
			throw new BaseError<DomainErrors>('COPIA_EM_PEDIDO_DE_OUTRO_TIPO', {
				id: this.id.value,
				tipo: this.tipo,
			})
		}
		// Depois da resposta, só a cópia que não aguenta mais um link se gera de novo (vencida ou quase).
		const regerarDepoisDeResponder =
			this.estadoAtual === EstadoPedido.RESPONDIDO &&
			(this.copiaViva(agora) === null || this.copiaPrecisaRenovar(agora))
		if (this.estadoAtual !== EstadoPedido.EM_ANALISE && !regerarDepoisDeResponder) {
			throw new BaseError<DomainErrors>('PEDIDO_EM_ESTADO_INVALIDO', {
				id: this.id.value,
				estado: this.estadoAtual,
			})
		}
	}

	/** Uma tentativa de mandar o link de novo ao e-mail do titular (URL nova, o mesmo arquivo), com o resultado. */
	registrarLinkReenviado(autorId: string, envio: EnvioResposta, agora = new Date()): void {
		// Antes da resposta não há o que reenviar: o primeiro link vai com ela.
		this.exigir([EstadoPedido.RESPONDIDO])
		/**
		 * Gravado **depois** do envio, com o resultado: um reenvio que não chegou ao titular fica no
		 * histórico como falho, e não como um "link reenviado" a cada tentativa (review do Codex no
		 * #74). A cópia viva foi exigida antes de assinar; aqui só se registra o que aconteceu.
		 */
		this.anotar(TipoEventoPedido.LINK_REENVIADO, autorId, agora, null, { envio })
	}

	/**
	 * Quem atende copiou o link para mandar ao telefone cadastrado do titular sem e-mail. Grava o
	 * canal, **nunca a URL** — o histórico é imutável, e um link nele seria um link eterno.
	 */
	registrarLinkCopiado(autorId: string, agora = new Date()): void {
		this.exigir([EstadoPedido.EM_ANALISE, EstadoPedido.RESPONDIDO])
		this.exigirCopiaViva(agora)
		this.anotar(TipoEventoPedido.LINK_COPIADO, autorId, agora, null, { canal: CanalResposta.TELEFONE })
	}

	/**
	 * A rotina diária: a cópia vencida sai do pedido e o evento fica sem autor. Devolve as chaves a
	 * apagar do bucket, ou `null` se não havia o que expirar.
	 */
	expirarCopia(agora = new Date()): { chavePdf: string; chaveZip: string } | null {
		if (!this.copiaAtual || this.copiaAtual.expiraEm.getTime() > agora.getTime()) return null
		const { chavePdf, chaveZip } = this.copiaAtual
		this.copiaAtual = null
		this.anotar(TipoEventoPedido.COPIA_EXPIRADA, null, agora)
		return { chavePdf, chaveZip }
	}

	/**
	 * A eliminação respondida responde junto as outras eliminações abertas do mesmo lead, com o mesmo texto (D-35, decisão do
	 * Gabriel de 05/12, P1 da #421): a pessoa que pediu pelo Direct e por e-mail não fica com um pedido que nenhuma resposta
	 * encerra. A identidade conferida no principal vale aqui, porque o titular é o mesmo; a pausa, se havia, termina. Cada
	 * evento leva o principal em `junto`.
	 */
	responderJunto(
		texto: string,
		entrega: EntregaDaResposta,
		principal: { id: string; meio: MeioConfirmacao },
		autorId: string,
		agora = new Date(),
	): void {
		if (this.tipo !== TipoPedido.ELIMINACAO || ESTADOS_FINAIS.has(this.estadoAtual)) {
			throw new BaseError<DomainErrors>('PEDIDO_EM_ESTADO_INVALIDO', {
				id: this.id.value,
				estado: this.estadoAtual,
			})
		}
		exigirTexto(texto)
		if (this.estadoAtual === EstadoPedido.AGUARDANDO_TITULAR) this.encerrarPausa()
		if (this.meio === null) {
			this.meio = principal.meio
			this.anotar(TipoEventoPedido.IDENTIDADE_CONFIRMADA, autorId, agora, null, {
				meio: principal.meio,
				junto: principal.id,
			})
		}
		this.encerrar(EstadoPedido.RESPONDIDO, entrega, agora)
		this.anotar(TipoEventoPedido.RESPONDIDO, autorId, agora, texto, { junto: principal.id })
	}

	private encerrar(estado: EstadoPedido, entrega: EntregaDaResposta, agora: Date): void {
		this.estadoAtual = estado
		this.encerrado = agora
		this.envio = entrega.canal === null ? EnvioResposta.PENDENTE : EnvioResposta.SEM_EMAIL
		this.canalDaResposta = entrega.canal
	}

	private encerrarPausa(): void {
		this.pausado = null
		this.estadoGuardado = null
	}

	private exigir(estados: readonly EstadoPedido[]): void {
		if (!estados.includes(this.estadoAtual)) {
			throw new BaseError<DomainErrors>('PEDIDO_EM_ESTADO_INVALIDO', {
				id: this.id.value,
				estado: this.estadoAtual,
				esperado: estados,
			})
		}
	}

	private anotar(
		tipo: TipoEventoPedido,
		/** Nulo só no evento da rotina (`COPIA_EXPIRADA`). */
		autorId: string | null,
		em: Date,
		texto: string | null = null,
		dados: Record<string, unknown> = {},
	): void {
		this.eventos.push({ id: new Id().value, tipo, autorId, texto, dados, em })
	}
}

/** O titular é um cliente ou um lead da captura: exatamente um dos dois (CHECK `pedido_titular_um_titular`). */
function umTitular(clienteId: string | null, leadId: string | null): boolean {
	return (clienteId === null) !== (leadId === null)
}

function exigirTexto(texto: string): void {
	if (texto.trim() === '') throw new BaseError<DomainErrors>('TEXTO_OBRIGATORIO')
}
