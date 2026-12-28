import { Canal, EstadoConversa, ehDoChat, MotivoDaBarra } from '@atendimento/enums'
import type { DomainErrors } from '@atendimento/errors'
import { type CampoDaQualificacao, Qualificacao, type QualificacaoProps } from '@atendimento/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/** D-20: o bot volta quando a pessoa escreve 24 h depois da última mensagem da equipe (ou do chamado). */
export const VOLTA_DO_BOT_EM_MS = 24 * 60 * 60 * 1000

const TENTATIVAS_ANTES_DE_BARRAR = 2
const TAMANHO_DO_CONTATO = 64
const TAMANHO_DO_ANUNCIO_ID = 64
const TAMANHO_DO_ANUNCIO_TITULO = 255
const TAMANHO_DO_MOTIVO = 160
const TAMANHO_DO_PERFIL_NOME = 120
const TAMANHO_DO_PERFIL_USERNAME = 64

export const PEDIU_UMA_PESSOA = 'Pediu para falar com uma pessoa'

const FALA: ReadonlySet<EstadoConversa> = new Set([EstadoConversa.QUALIFICANDO, EstadoConversa.ENTREGUE])

export interface ConversaProps {
	id: string
	canal: Canal
	/** O IGSID no Instagram, o telefone no WhatsApp, o SHA-256 da sessão no chat do site e do app (C-6). */
	contato: string
	estado: EstadoConversa
	qualificacao: QualificacaoProps
	tentativasSemResposta: number
	/**
	 * A última entrada de uma pessoa: o chamado, ou a última mensagem da equipe. Obrigatória em `COM_PESSOA`, e fica
	 * depois da volta ao bot para reconhecer o eco atrasado de antes dela.
	 */
	comPessoaDesde: Date | null
	anuncioId: string | null
	anuncioTitulo: string | null
	leadId: string | null
	/** A Duda chamou alguém e ninguém respondeu ainda (task 130.5): a hora e o porquê. Nulos fora da espera. */
	chamadoEm: Date | null
	chamadoMotivo: string | null
	/** O perfil do Instagram, para a equipe achar a pessoa na caixa do Direct. */
	perfilNome: string | null
	perfilUsername: string | null
}

const recusar = (): never => {
	throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
}

const cortado = (valor: string | null | undefined, maximo: number) => valor?.trim().slice(0, maximo) || null

/** Uma conversa por pessoa por canal (spec do atendimento). Guarda a qualificação e onde o bot está. */
export class Conversa extends AggregateRoot {
	private constructor(
		id: Id,
		readonly canal: Canal,
		readonly contato: string,
		private estadoAtual: EstadoConversa,
		private dados: Qualificacao,
		private tentativas: number,
		private desde: Date | null,
		private idDoAnuncio: string | null,
		private tituloDoAnuncio: string | null,
		private lead: string | null,
		private chamado: { em: Date; motivo: string | null } | null,
		private perfil: { nome: string | null; username: string | null },
	) {
		super(id)
	}

	static abrir({
		canal,
		contato,
		anuncioId,
		anuncioTitulo,
	}: {
		canal: Canal
		contato: string
		anuncioId?: string | null
		anuncioTitulo?: string | null
	}): Conversa {
		const limpo = contato.trim()
		if (!limpo || limpo.length > TAMANHO_DO_CONTATO) throw new BaseError<DomainErrors>('CONTATO_INVALIDO')
		if (!Object.values(Canal).includes(canal))
			throw new BaseError<DomainErrors>('CONTATO_INVALIDO', { canal })
		return new Conversa(
			new Id(),
			canal,
			limpo,
			EstadoConversa.QUALIFICANDO,
			Qualificacao.vazia(),
			0,
			null,
			cortado(anuncioId, TAMANHO_DO_ANUNCIO_ID),
			cortado(anuncioTitulo, TAMANHO_DO_ANUNCIO_TITULO),
			null,
			null,
			{ nome: null, username: null },
		)
	}

	/** Ressuscita do banco revalidando o que `abrir` e as transições garantem, como a `Jornada`. */
	static restore(props: ConversaProps): Conversa {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('CONVERSA_CORROMPIDA', { id: props.id, motivo, valor })
		}
		if (!Object.values(EstadoConversa).includes(props.estado)) corromper('estado desconhecido', props.estado)
		if (!Object.values(Canal).includes(props.canal)) corromper('canal desconhecido', props.canal)
		if (!Number.isInteger(props.tentativasSemResposta) || props.tentativasSemResposta < 0) {
			corromper('tentativas fora de 0..', props.tentativasSemResposta)
		}
		if (props.estado === EstadoConversa.COM_PESSOA && !props.comPessoaDesde)
			corromper('com pessoa sem data', null)
		if (props.estado === EstadoConversa.ENTREGUE && !props.leadId) corromper('entregue sem lead', null)
		let qualificacao = Qualificacao.vazia()
		try {
			qualificacao = Qualificacao.restore(props.qualificacao)
		} catch (erro) {
			corromper('qualificação inválida', (erro as BaseError<DomainErrors>).details)
		}
		return new Conversa(
			new Id(props.id),
			props.canal,
			props.contato,
			props.estado,
			qualificacao,
			props.tentativasSemResposta,
			props.comPessoaDesde,
			props.anuncioId,
			props.anuncioTitulo,
			props.leadId,
			props.chamadoEm ? { em: props.chamadoEm, motivo: props.chamadoMotivo } : null,
			{ nome: props.perfilNome, username: props.perfilUsername },
		)
	}

	get estado(): EstadoConversa {
		return this.estadoAtual
	}

	get qualificacao(): Qualificacao {
		return this.dados
	}

	get tentativasSemResposta(): number {
		return this.tentativas
	}

	get comPessoaDesde(): Date | null {
		return this.desde
	}

	get anuncioId(): string | null {
		return this.idDoAnuncio
	}

	get anuncioTitulo(): string | null {
		return this.tituloDoAnuncio
	}

	/** A primeira mensagem de quem clicou num anúncio traz o `referral`; o anúncio que já está na conversa não muda. */
	veioDoAnuncio(id: string, titulo: string | null): void {
		if (this.idDoAnuncio) return
		this.idDoAnuncio = cortado(id, TAMANHO_DO_ANUNCIO_ID)
		this.tituloDoAnuncio = this.idDoAnuncio ? cortado(titulo, TAMANHO_DO_ANUNCIO_TITULO) : null
	}

	get leadId(): string | null {
		return this.lead
	}

	get chamadoEm(): Date | null {
		return this.chamado?.em ?? null
	}

	get chamadoMotivo(): string | null {
		return this.chamado?.motivo ?? null
	}

	get perfilNome(): string | null {
		return this.perfil.nome
	}

	get perfilUsername(): string | null {
		return this.perfil.username
	}

	/** O que a Meta não disse desta vez fica como estava. */
	guardarPerfil({ nome, username }: { nome: string | null; username: string | null }): void {
		this.perfil = {
			nome: cortado(nome, TAMANHO_DO_PERFIL_NOME) ?? this.perfil.nome,
			username: cortado(username, TAMANHO_DO_PERFIL_USERNAME) ?? this.perfil.username,
		}
	}

	/** O bot só fala em `QUALIFICANDO` e `ENTREGUE`; em `COM_PESSOA` fica calado até o D-20. */
	get botFala(): boolean {
		return FALA.has(this.estadoAtual)
	}

	/** Grava o que a pessoa disse. Campo novo zera as tentativas sem resposta (D-14). */
	qualificar(parcial: Partial<QualificacaoProps>): void {
		if (!this.botFala) recusar()
		const antes = JSON.stringify(this.dados.props())
		this.dados = this.dados.com(parcial)
		if (JSON.stringify(this.dados.props()) !== antes) this.tentativas = 0
	}

	/** O bot perguntou a qualificação de novo. Duas sem resposta deixam barrar por curiosidade (D-14). */
	qualificacaoPerguntada(): void {
		this.exigir(EstadoConversa.QUALIFICANDO)
		this.tentativas += 1
	}

	/** O que falta para entregar o lead. No chat não há qualificação: o nome e o WhatsApp bastam (C-4). */
	faltando(): CampoDaQualificacao[] {
		const faltando = this.dados.faltando()
		return ehDoChat(this.canal)
			? faltando.filter(campo => campo === 'nome' || campo === 'telefone')
			: faltando
	}

	/** Recusa a entrega fora de `QUALIFICANDO` ou com algo faltando. */
	exigirEntregavel(): void {
		this.exigir(EstadoConversa.QUALIFICANDO)
		const faltando = this.faltando()
		if (faltando.length) throw new BaseError<DomainErrors>('QUALIFICACAO_INCOMPLETA', { faltando })
	}

	entregue(leadId: string): void {
		this.exigirEntregavel()
		this.lead = new Id(leadId).value
		this.estadoAtual = EstadoConversa.ENTREGUE
	}

	/** Só curiosidade barra (D-14); o motivo de "sem resposta" pede duas tentativas. */
	barrada(motivo: MotivoDaBarra): void {
		this.exigir(EstadoConversa.QUALIFICANDO)
		if (!Object.values(MotivoDaBarra).includes(motivo)) recusar()
		if (
			motivo === MotivoDaBarra.SEM_RESPOSTA_DA_QUALIFICACAO &&
			this.tentativas < TENTATIVAS_ANTES_DE_BARRAR
		) {
			throw new BaseError<DomainErrors>('BARRA_ANTES_DA_SEGUNDA_TENTATIVA', { tentativas: this.tentativas })
		}
		this.estadoAtual = EstadoConversa.BARRADA
	}

	semInteresse(): void {
		if (this.estadoAtual === EstadoConversa.COM_PESSOA || this.estadoAtual === EstadoConversa.ENCERRADA)
			recusar()
		this.estadoAtual = EstadoConversa.ENCERRADA
	}

	/** A pessoa pediu alguém, ou o bot chamou (D-12). Com WhatsApp, o lead já existe. `em` é a hora do servidor. */
	chamouPessoa(em: Date, { leadId, motivo }: { leadId?: string; motivo?: string } = {}): void {
		if (this.estadoAtual === EstadoConversa.ENCERRADA) recusar()
		if (leadId) this.lead ??= new Id(leadId).value
		this.chamado = { em, motivo: cortado(motivo, TAMANHO_DO_MOTIVO) ?? PEDIU_UMA_PESSOA }
		this.comPessoa(em)
	}

	/** O "Já resolvi" da gerente: sai da espera, e o bot segue calado até o D-20. `false` se já tinha saído. */
	resolverChamado(): boolean {
		const esperava = this.chamado !== null
		this.chamado = null
		return esperava
	}

	/** Eco de mensagem que o bot não mandou: alguém da DW entrou, e o bot para. `em` é a hora da mensagem. */
	equipeEscreveu(em: Date): void {
		// eco atrasado de antes da volta ao bot (Codex na #411): a equipe já tinha sido contada
		if (this.estadoAtual !== EstadoConversa.COM_PESSOA && this.desde && em <= this.desde) return
		// o eco de antes do chamado não é resposta a ele
		if (this.chamado && em >= this.chamado.em) this.chamado = null
		this.comPessoa(em)
	}

	/**
	 * A mensagem da pessoa devolve a conversa ao bot: a encerrada, sempre (decisão do Gabriel em 03/12: quem disse que
	 * não tinha interesse e volta a escrever é atendido de novo); a barrada, sempre, retomando a qualificação do ponto em
	 * que parou (D-24, decisão do Gabriel em 04/12); a que está com uma pessoa, 24 h depois da equipe ou do chamado (D-20).
	 */
	pessoaEscreveu(em: Date): void {
		const voltaSempre =
			this.estadoAtual === EstadoConversa.ENCERRADA || this.estadoAtual === EstadoConversa.BARRADA
		const prazoDaEquipe =
			this.estadoAtual === EstadoConversa.COM_PESSOA &&
			this.desde !== null &&
			em.getTime() - this.desde.getTime() >= VOLTA_DO_BOT_EM_MS
		if (!voltaSempre && !prazoDaEquipe) return
		this.tentativas = 0
		this.chamado = null
		this.estadoAtual = this.lead ? EstadoConversa.ENTREGUE : EstadoConversa.QUALIFICANDO
	}

	/**
	 * A conversa passou para a equipe com nome e WhatsApp anotados: o lead nasce na passagem ("lead criado se já tiver
	 * WhatsApp", spec; D-28 pede o nome também).
	 */
	leadDaPassagem(leadId: string): void {
		this.exigir(EstadoConversa.COM_PESSOA)
		if (this.lead) recusar()
		this.lead = new Id(leadId).value
	}

	/** O eco gravado como da equipe era do próprio bot (D-25): a conversa volta ao estado que tinha antes dele. */
	ecoEraDoBot(antes: Pick<Conversa, 'estado' | 'comPessoaDesde' | 'chamadoEm' | 'chamadoMotivo'>): void {
		this.estadoAtual = antes.estado
		this.desde = antes.comPessoaDesde
		this.chamado = antes.chamadoEm ? { em: antes.chamadoEm, motivo: antes.chamadoMotivo } : null
	}

	props(): ConversaProps {
		return {
			id: this.id.value,
			canal: this.canal,
			contato: this.contato,
			estado: this.estadoAtual,
			qualificacao: this.dados.props(),
			tentativasSemResposta: this.tentativas,
			comPessoaDesde: this.desde,
			anuncioId: this.anuncioId,
			anuncioTitulo: this.anuncioTitulo,
			leadId: this.lead,
			chamadoEm: this.chamadoEm,
			chamadoMotivo: this.chamadoMotivo,
			perfilNome: this.perfil.nome,
			perfilUsername: this.perfil.username,
		}
	}

	/** O eco pode chegar fora de ordem: vale a hora mais nova. */
	private comPessoa(em: Date): void {
		if (!this.desde || em > this.desde) this.desde = em
		this.estadoAtual = EstadoConversa.COM_PESSOA
	}

	private exigir(estado: EstadoConversa): void {
		if (this.estadoAtual !== estado) recusar()
	}
}
