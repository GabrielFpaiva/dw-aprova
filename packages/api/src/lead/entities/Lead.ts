import { EstadoLead, type OrigemDoLead, TriagemDoLead } from '@lead/enums'
import type { DomainErrors } from '@lead/errors'
import { type DadosDaOrigemComercial, OrigemComercial, textoOuNulo } from '@lead/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/**
 * RECUPERADO é destino de toda etapa não terminal, e só se alcança pela `liberar()`, que
 * exige motivo — `registrarContato()` recusa esse destino de propósito. Recuperar sem motivo
 * é exatamente o rastro de que a regra de auditoria não abre mão, e desde a migration 0007 o
 * banco também recusa: ver o CHECK `lead_recuperado_exige_rastro`.
 *
 * SEM_POSSIBILIDADE volta para CONTATO_PENDENTE porque a tela chama esse estado de "sem
 * possibilidade no momento" — é decisão sobre agora, não sobre sempre.
 */
const TRANSICOES: Record<EstadoLead, EstadoLead[]> = {
	[EstadoLead.NOVO]: [EstadoLead.CONTATO_PENDENTE, EstadoLead.RECUPERADO, EstadoLead.SEM_POSSIBILIDADE],
	[EstadoLead.CONTATO_PENDENTE]: [
		EstadoLead.CONTATO_REALIZADO,
		EstadoLead.RECUPERADO,
		EstadoLead.SEM_POSSIBILIDADE,
	],
	[EstadoLead.CONTATO_REALIZADO]: [
		EstadoLead.EM_AVALIACAO,
		EstadoLead.RECUPERADO,
		EstadoLead.SEM_POSSIBILIDADE,
	],
	[EstadoLead.EM_AVALIACAO]: [EstadoLead.RECUPERADO, EstadoLead.SEM_POSSIBILIDADE],
	[EstadoLead.RECUPERADO]: [],
	[EstadoLead.SEM_POSSIBILIDADE]: [EstadoLead.CONTATO_PENDENTE],
}

/** A B02 oferece "Encerrar" onde a máquina de estados deixa ir a SEM_POSSIBILIDADE (lido de `TRANSICOES`). */
export function podeEncerrarSemPossibilidade(estado: EstadoLead): boolean {
	return TRANSICOES[estado].includes(EstadoLead.SEM_POSSIBILIDADE)
}

/** A ordem do atendimento, para a fusão (task 75) saber qual dos dois leads andou mais. */
const ORDEM_DO_ATENDIMENTO = [
	EstadoLead.NOVO,
	EstadoLead.CONTATO_PENDENTE,
	EstadoLead.CONTATO_REALIZADO,
	EstadoLead.EM_AVALIACAO,
] as const

/**
 * Os destinos do "Avançar para…" e do "Voltar para…" da gerente (21/12), pelas regras de `Lead.forcarEtapa`: as
 * etapas do atendimento à frente e atrás. Recuperado e sem possibilidade não saem por aqui.
 */
export function destinosDoForcarDoLead(estado: EstadoLead): { avancar: EstadoLead[]; voltar: EstadoLead[] } {
	const linha = ORDEM_DO_ATENDIMENTO as readonly EstadoLead[]
	const i = linha.indexOf(estado)
	if (i < 0) return { avancar: [], voltar: [] }
	return { avancar: linha.slice(i + 1), voltar: linha.slice(0, i) }
}

export interface LeadProps extends DadosDaOrigemComercial {
	id: string
	/** Nulo no lead da captura, que nasce antes do CPF (task 60). */
	clienteId: string | null
	estado: EstadoLead
	motivoLiberacao: string | null
	liberadoPor: string | null
	liberadoEm: Date | null
	observacao?: string | null
	nome?: string | null
	telefone?: string | null
	/** O responsável do lead da captura (task 63); nulo no lead com cliente, cujo responsável é o do cliente. */
	responsavelId?: string | null
	triagem?: TriagemDoLead | null
	triagemDescricao?: string | null
	triadaPor?: string | null
	triadaEm?: Date | null
	triagemDelegadaA?: string | null
	triagemDelegadaEm?: Date | null
}

/** A triagem gravada (task 62): o resultado, o texto, quem triou e quando. */
interface TriagemGravada {
	resultado: TriagemDoLead
	descricao: string | null
	por: Id
	em: Date
}

/** A delegação viva da triagem a um correspondente (task 62). */
interface Delegacao {
	a: Id
	em: Date
}

/**
 * A porta de entrada de todo cliente (task 60, decisão 4 da supertask de 29/09). Nasce em três lugares:
 * no app, quando o CPF é novo (`IdentificarCliente`); no Hub, no cadastro manual e no "Novo lead"
 * (`CadastrarCliente`, `CadastrarLeadPeloHub`); e na página de captura, antes do CPF (`capturar`,
 * `CapturarLead`). Antes da task 60 era só o acompanhamento de um bloqueio de crédito.
 *
 * O lead da captura não tem cliente: tem o nome e o WhatsApp que a pessoa deixou. Os outros têm cliente,
 * e o contato mora nele. Um dos dois sempre existe (a regra de `capturar` e o CHECK `lead_tem_contato`).
 */
/**
 * A origem sem o corretor de origem quando o cliente já tem outro corretor (decisão do Pablo, 30/09): o
 * follow-up volta ao corretor de origem (`DONO_DO_FOLLOW_UP`), e o do cliente é quem segue com ele. O resto
 * da chegada (canal, campanha, anúncio, link) fica. Sem corretor no cliente, ou o mesmo, nada muda.
 */
function semOutroCorretorDeOrigem(
	origem: OrigemComercial,
	corretorDoClienteId: string | null,
): OrigemComercial {
	const deOrigem = origem.corretorOrigemId?.value ?? null
	if (!corretorDoClienteId || !deOrigem || deOrigem === corretorDoClienteId) return origem
	return OrigemComercial.criar({
		origem: origem.origem,
		campanha: origem.campanha,
		anuncio: origem.anuncio,
		link: origem.link,
		corretorOrigemId: null,
	})
}

export class Lead extends AggregateRoot {
	private constructor(
		id: Id,
		private cliente: Id | null,
		private estadoAtual: EstadoLead,
		private motivo: string | null,
		private autor: Id | null,
		private quando: Date | null,
		/**
		 * De onde veio (task 60) e o que o corretor anotou no "Novo lead" (decisão do Gabriel, 30/09).
		 * Nascem com o lead e nenhuma transição mexe neles; só o vínculo ao cliente (task 75) decide qual
		 * origem fica (`fundir`, `vincularAoCliente`).
		 */
		private origemGravada: OrigemComercial,
		readonly observacao: string | null,
		private nomeDaCaptura: string | null,
		private telefoneDaCaptura: string | null,
		private responsavel: Id | null = null,
		private triagemGravada: TriagemGravada | null = null,
		private delegacao: Delegacao | null = null,
	) {
		super(id)
	}

	/** O lead de quem já tem cliente: o app, o cadastro manual e o "Novo lead" do Hub. */
	static create({
		clienteId,
		observacao,
		...origem
	}: { clienteId: string; observacao?: string | null } & DadosDaOrigemComercial): Lead {
		return new Lead(
			new Id(),
			new Id(clienteId),
			EstadoLead.NOVO,
			null,
			null,
			null,
			OrigemComercial.criar(origem),
			textoOuNulo(observacao),
			null,
			null,
		)
	}

	/**
	 * O lead da página de captura (task 61): nome e WhatsApp, sem CPF e por isso sem cliente. Sem os dois,
	 * não haveria como chamar a pessoa, e o lead seria só ruído na fila do Gerente.
	 */
	static capturar({
		nome,
		telefone,
		observacao,
		...origem
	}: { nome: string; telefone: string; observacao?: string | null } & DadosDaOrigemComercial): Lead {
		const nomeLimpo = textoOuNulo(nome)
		const telefoneLimpo = textoOuNulo(telefone)
		if (!nomeLimpo || !telefoneLimpo) throw new BaseError<DomainErrors>('CONTATO_OBRIGATORIO')
		return new Lead(
			new Id(),
			null,
			EstadoLead.NOVO,
			null,
			null,
			null,
			OrigemComercial.criar(origem),
			textoOuNulo(observacao),
			nomeLimpo,
			telefoneLimpo,
		)
	}

	static restore(props: LeadProps): Lead {
		return new Lead(
			new Id(props.id),
			props.clienteId ? new Id(props.clienteId) : null,
			props.estado,
			props.motivoLiberacao,
			props.liberadoPor ? new Id(props.liberadoPor) : null,
			props.liberadoEm,
			OrigemComercial.criar(props),
			textoOuNulo(props.observacao),
			textoOuNulo(props.nome),
			textoOuNulo(props.telefone),
			props.responsavelId ? new Id(props.responsavelId) : null,
			props.triagem && props.triadaPor && props.triadaEm
				? {
						resultado: props.triagem,
						descricao: textoOuNulo(props.triagemDescricao),
						por: new Id(props.triadaPor),
						em: props.triadaEm,
					}
				: null,
			props.triagemDelegadaA && props.triagemDelegadaEm
				? { a: new Id(props.triagemDelegadaA), em: props.triagemDelegadaEm }
				: null,
		)
	}

	/** Nulo no lead da captura até o vínculo com o cliente (task 75). */
	get clienteId(): Id | null {
		return this.cliente
	}

	/** O nome que a pessoa deixou na página de captura (task 60); nulo nos outros leads. */
	get nome(): string | null {
		return this.nomeDaCaptura
	}

	/** O WhatsApp que a pessoa deixou na página de captura (task 60). */
	get telefone(): string | null {
		return this.telefoneDaCaptura
	}

	get origemComercial(): OrigemComercial {
		return this.origemGravada
	}

	get origem(): OrigemDoLead | null {
		return this.origemGravada.origem
	}

	get campanha(): string | null {
		return this.origemComercial.campanha
	}

	get anuncio(): string | null {
		return this.origemComercial.anuncio
	}

	get link(): string | null {
		return this.origemComercial.link
	}

	get corretorOrigemId(): Id | null {
		return this.origemComercial.corretorOrigemId
	}

	/**
	 * O corretor que aceitou o lead da captura (task 63). O lead com cliente não tem responsável próprio: o
	 * dele é o `cliente.corretor_id` (decisão 4 da supertask de 29/09).
	 */
	get responsavelId(): Id | null {
		return this.responsavel
	}

	/**
	 * O aceite do envio dá responsável ao lead da captura, que não tem cliente onde gravá-lo. Com cliente, o
	 * responsável muda no cliente (`CarteiraDoCorretor.transferirCliente`), e não aqui: duas cópias do
	 * responsável acabariam discordando (o CHECK `lead_responsavel_so_na_captura` diz o mesmo).
	 */
	receberResponsavel(corretorId: string): void {
		if (this.cliente) throw new BaseError<DomainErrors>('RESPONSAVEL_E_DO_CLIENTE')
		this.responsavel = new Id(corretorId)
	}

	get estado(): EstadoLead {
		return this.estadoAtual
	}

	/**
	 * O lead da captura ganha o cliente do CPF que o Gerente informou (task 75), quando o cliente ainda não
	 * tem lead. O responsável próprio sai: com cliente, o responsável mora no `cliente.corretor_id` (decisão 4 e
	 * CHECK `lead_responsavel_so_na_captura`), e quem vincula o leva para lá antes. Origem e contato ficam.
	 *
	 * **Cliente que já tem corretor** (`corretorDoClienteId`; decisão do Pablo, 30/09, review da #194): ele
	 * continua com esse corretor, e o follow-up também — o follow-up volta ao corretor de origem do lead
	 * (`DONO_DO_FOLLOW_UP`), e sem este cuidado o corretor do link da captura passaria à frente de quem já
	 * atendia o cliente. Esse corretor de origem sai; o resto da chegada (canal, campanha, anúncio, link) fica,
	 * porque é o único registro de como a pessoa chegou. Sem lead até aqui, o follow-up desse cliente já ia ao
	 * `cliente.corretor_id`, e segue indo.
	 */
	vincularAoCliente(
		clienteId: string,
		{ corretorDoClienteId }: { corretorDoClienteId: string | null } = { corretorDoClienteId: null },
	): void {
		if (this.cliente) throw new BaseError<DomainErrors>('LEAD_JA_VINCULADO')
		this.cliente = new Id(clienteId)
		this.responsavel = null
		this.origemGravada = semOutroCorretorDeOrigem(this.origemGravada, corretorDoClienteId)
	}

	/**
	 * A correção a pedido do titular (LGPD, task 75) do contato que a pessoa deixou na captura. Só no lead sem
	 * cliente: o de quem tem cliente se corrige no cadastro dele. Devolve o que mudou de fato, como
	 * `Cliente.corrigirDados`: um campo reenviado igual não é correção.
	 */
	corrigirContato(dados: { nome?: string; telefone?: string }): ('nome' | 'telefone')[] {
		if (this.cliente) throw new BaseError<DomainErrors>('LEAD_JA_VINCULADO')
		const mudaram: ('nome' | 'telefone')[] = []
		const nome = textoOuNulo(dados.nome)
		const telefone = textoOuNulo(dados.telefone)
		if (nome && nome !== this.nomeDaCaptura) {
			this.nomeDaCaptura = nome
			mudaram.push('nome')
		}
		if (telefone && telefone !== this.telefoneDaCaptura) {
			this.telefoneDaCaptura = telefone
			mudaram.push('telefone')
		}
		return mudaram
	}

	/**
	 * A correção a pedido do titular do cliente vinculado (review da #194): o nome e o WhatsApp deixados na
	 * captura ficam no lead depois do vínculo, e a cópia dos dados os mostra. Troca só a cópia que existe (o
	 * lead que não veio da captura não ganha uma) e devolve o que mudou de fato.
	 */
	corrigirCopiaDoContato(dados: { nome?: string; telefone?: string }): ('nome' | 'telefone')[] {
		const mudaram: ('nome' | 'telefone')[] = []
		const nome = textoOuNulo(dados.nome)
		const telefone = textoOuNulo(dados.telefone)
		if (nome && this.nomeDaCaptura !== null && nome !== this.nomeDaCaptura) {
			this.nomeDaCaptura = nome
			mudaram.push('nome')
		}
		if (telefone && this.telefoneDaCaptura !== null && telefone !== this.telefoneDaCaptura) {
			this.telefoneDaCaptura = telefone
			mudaram.push('telefone')
		}
		return mudaram
	}

	/**
	 * Funde o lead da captura no lead do cliente que já tinha um (task 75): o CPF que o Gerente informou já é
	 * de um cliente com lead, e `lead.cliente_id` é único (um lead por pessoa). Fica o lead do cliente (o id, o
	 * cliente, a observação); do da captura vêm:
	 *
	 * - **a origem inteira de um dos dois**, nunca campos misturados (a campanha de um, o corretor de origem
	 *   do outro contariam uma chegada que não houve). No cliente sem corretor, quem escolhe é o vínculo
	 *   (`origemDaCaptura`): a do mais antigo ("gravada uma vez", decisão 4, é a do primeiro contato). No
	 *   cliente que já tem corretor (`corretorDoClienteId`), ele segue com esse corretor, e o follow-up, que
	 *   volta ao corretor de origem, também (decisão do Pablo, 30/09): fica a origem que aponta para ele (a da
	 *   captura só se a do cliente não aponta), senão a do lead do cliente; e o corretor de origem que não é o
	 *   do cliente sai, como no `vincularAoCliente` (review da #197);
	 * - o **contato** da captura, se o lead do cliente não tem (é o que a pessoa deixou, e a cópia do titular o
	 *   mostra);
	 * - o **estado** mais adiantado do atendimento (`NOVO` → `CONTATO_PENDENTE` → `CONTATO_REALIZADO` →
	 *   `EM_AVALIACAO`): o corretor que falou com a pessoa pela captura não volta ao começo. O recuperado do
	 *   lead do cliente fica (tem rastro e decisão próprios). O sem possibilidade cede ao estado da captura: é
	 *   decisão sobre aquele momento (a transição volta a `CONTATO_PENDENTE`), e a pessoa que volta pela página
	 *   de contato abriu um atendimento novo — mantido, o lead fundido saía da fila e ninguém a chamava (review
	 *   da #194). `estadoDaCaptura` diz ao repositório de quem é a espera (`updated_at`);
	 * - a **triagem** mais recente e, sem delegação viva no lead do cliente, a da captura.
	 *
	 * O responsável da captura não entra: com cliente, ele mora no cliente, e quem funde o leva para lá antes.
	 */
	static fundir(
		doCliente: Lead,
		daCaptura: Lead,
		{
			origemDaCaptura,
			corretorDoClienteId = null,
		}: { origemDaCaptura: boolean; corretorDoClienteId?: string | null },
	): { lead: Lead; estadoDaCaptura: boolean } {
		if (!doCliente.cliente || daCaptura.cliente) throw new BaseError<DomainErrors>('LEAD_JA_VINCULADO')

		const atendimento = ORDEM_DO_ATENDIMENTO as readonly EstadoLead[]
		const estadoDaCaptura =
			doCliente.estadoAtual === EstadoLead.SEM_POSSIBILIDADE ||
			(atendimento.includes(doCliente.estadoAtual) &&
				atendimento.indexOf(daCaptura.estadoAtual) > atendimento.indexOf(doCliente.estadoAtual))
		const doEstado = estadoDaCaptura ? daCaptura : doCliente
		const apontaParaOCorretor = (lead: Lead) =>
			lead.origemGravada.corretorOrigemId?.value === corretorDoClienteId
		const daOrigem =
			corretorDoClienteId === null
				? origemDaCaptura
					? daCaptura
					: doCliente
				: apontaParaOCorretor(daCaptura) && !apontaParaOCorretor(doCliente)
					? daCaptura
					: doCliente
		const triagens = [doCliente.triagemGravada, daCaptura.triagemGravada].filter(
			(t): t is TriagemGravada => t !== null,
		)
		const triagem = triagens.sort((a, b) => b.em.getTime() - a.em.getTime())[0] ?? null

		const lead = new Lead(
			doCliente.id,
			doCliente.cliente,
			doEstado.estadoAtual,
			doEstado.motivo,
			doEstado.autor,
			doEstado.quando,
			semOutroCorretorDeOrigem(daOrigem.origemGravada, corretorDoClienteId),
			doCliente.observacao ?? daCaptura.observacao,
			doCliente.nomeDaCaptura ?? daCaptura.nomeDaCaptura,
			doCliente.telefoneDaCaptura ?? daCaptura.telefoneDaCaptura,
			null,
			triagem,
			doCliente.delegacao ?? daCaptura.delegacao,
		)
		return { lead, estadoDaCaptura }
	}

	get motivoLiberacao(): string | null {
		return this.motivo
	}

	get liberadoPor(): Id | null {
		return this.autor
	}

	get liberadoEm(): Date | null {
		return this.quando
	}

	get triagem(): TriagemDoLead | null {
		return this.triagemGravada?.resultado ?? null
	}

	get triagemDescricao(): string | null {
		return this.triagemGravada?.descricao ?? null
	}

	get triadaPor(): Id | null {
		return this.triagemGravada?.por ?? null
	}

	get triadaEm(): Date | null {
		return this.triagemGravada?.em ?? null
	}

	/** O correspondente com quem a triagem está agora; nulo quando está com o Gerente. */
	get triagemDelegadaA(): Id | null {
		return this.delegacao?.a ?? null
	}

	get triagemDelegadaEm(): Date | null {
		return this.delegacao?.em ?? null
	}

	/**
	 * A triagem do lead (task 62, decisão 5): o que se apurou do nome da pessoa. Não mexe no estado (a
	 * triagem é um atributo do lead, não uma etapa) e pode ser refeita: a última vale, e o evento
	 * `triar_lead` guarda as anteriores. Triar encerra a delegação: o trabalho que ela pedia foi feito.
	 */
	triar({
		triagem,
		descricao,
		usuarioId,
	}: {
		triagem: TriagemDoLead
		descricao?: string | null
		usuarioId: string
	}): void {
		const texto = textoOuNulo(descricao)
		if (triagem === TriagemDoLead.OUTRO && !texto) {
			throw new BaseError<DomainErrors>('DESCRICAO_OBRIGATORIA')
		}
		this.triagemGravada = { resultado: triagem, descricao: texto, por: new Id(usuarioId), em: new Date() }
		this.delegacao = null
	}

	/**
	 * Passa a triagem a um correspondente, que a vê na visão geral dele (C01). Delegar de novo troca o
	 * correspondente; um lead já triado pode ser delegado para uma segunda opinião.
	 */
	delegarTriagem(correspondenteId: string): void {
		this.delegacao = { a: new Id(correspondenteId), em: new Date() }
	}

	/**
	 * O Gerente pega a triagem de volta. Sem delegação (o correspondente já triou, ou outra aba retomou)
	 * não há o que retomar, e nada é gravado.
	 */
	retomarTriagem(): void {
		if (!this.delegacao) throw new BaseError<DomainErrors>('TRIAGEM_NAO_DELEGADA')
		this.delegacao = null
	}

	/**
	 * A transição é checada antes da regra do motivo: de RECUPERADO ou SEM_POSSIBILIDADE não
	 * existe caminho para RECUPERADO, e a resposta honesta ali é TRANSICAO_INVALIDA (409).
	 * Responder LIBERACAO_EXIGE_MOTIVO (422) prometeria que informar um motivo resolveria.
	 */
	registrarContato(destino: EstadoLead): void {
		this.garantirTransicao(destino)

		if (destino === EstadoLead.RECUPERADO) {
			throw new BaseError<DomainErrors>('LIBERACAO_EXIGE_MOTIVO')
		}
		this.transicionar(destino)
	}

	encerrarSemPossibilidade(): void {
		this.transicionar(EstadoLead.SEM_POSSIBILIDADE)
	}

	/**
	 * A pessoa parada como "sem possibilidade no momento" voltou a procurar a DW pelo Instagram, e a Duda a qualificou de
	 * novo: o lead volta à fila do Gerente como `NOVO` (D-29, decisão do Gabriel em 04/12). Fora da `TRANSICOES` de
	 * propósito: na B02, o corretor que retoma vai a `CONTATO_PENDENTE`. Volta para o Gerente distribuir: sem o responsável,
	 * a triagem e a delegação de quem o encerrou (sem isso a A02 o mostrava atribuído, fora do `SEM_CORRETOR`).
	 */
	voltarPelaDuda(): void {
		if (this.estadoAtual !== EstadoLead.SEM_POSSIBILIDADE)
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		this.estadoAtual = EstadoLead.NOVO
		this.responsavel = null
		this.triagemGravada = null
		this.delegacao = null
	}

	/**
	 * O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12): leva o lead a qualquer etapa do
	 * atendimento (novo, contato pendente, contato realizado, em avaliação), à frente ou atrás, fora de `TRANSICOES`.
	 * O motivo fica na auditoria (`forcar_etapa`). Recuperado e sem possibilidade não entram: o recuperado tem o rastro
	 * próprio (`liberar`, com motivo, e o CHECK `lead_recuperado_exige_rastro`), e o sem possibilidade é decisão do
	 * encerramento, que tem caminho próprio de ida e volta.
	 */
	forcarEtapa(para: EstadoLead): {
		de: EstadoLead
		para: EstadoLead
		direcao: 'AVANCAR' | 'VOLTAR'
		puladas: EstadoLead[]
	} {
		const linha = ORDEM_DO_ATENDIMENTO as readonly EstadoLead[]
		const de = this.estadoAtual
		if (!linha.includes(de)) throw new BaseError<DomainErrors>('FORCAR_DE_ETAPA_ENCERRADA')
		if (!linha.includes(para) || para === de) throw new BaseError<DomainErrors>('ETAPA_DE_DESTINO_INVALIDA')
		const [daqui, ali] = [linha.indexOf(de), linha.indexOf(para)]
		const direcao = ali > daqui ? 'AVANCAR' : 'VOLTAR'
		const puladas = linha.slice(Math.min(daqui, ali) + 1, Math.max(daqui, ali))
		this.estadoAtual = para
		return { de, para, direcao, puladas: [...puladas] }
	}

	liberar({ motivo, usuarioId }: { motivo: string; usuarioId: string }): void {
		const limpo = motivo.trim()
		if (limpo.length === 0) {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO')
		}
		this.transicionar(EstadoLead.RECUPERADO)
		this.motivo = limpo
		this.autor = new Id(usuarioId)
		this.quando = new Date()
	}

	private garantirTransicao(destino: EstadoLead): void {
		if (!TRANSICOES[this.estadoAtual].includes(destino)) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
	}

	private transicionar(destino: EstadoLead): void {
		this.garantirTransicao(destino)
		this.estadoAtual = destino
	}
}
