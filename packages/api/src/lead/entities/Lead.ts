import { EstadoLead, type OrigemDoLead } from '@lead/enums'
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
export class Lead extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id | null,
		private estadoAtual: EstadoLead,
		private motivo: string | null,
		private autor: Id | null,
		private quando: Date | null,
		/**
		 * De onde veio (task 60) e o que o corretor anotou no "Novo lead" (decisão do Gabriel, 30/09).
		 * Nascem com o lead e não mudam: nenhuma transição mexe neles.
		 */
		readonly origemComercial: OrigemComercial,
		readonly observacao: string | null,
		readonly nome: string | null,
		readonly telefone: string | null,
		private responsavel: Id | null = null,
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
		...origem
	}: { nome: string; telefone: string } & DadosDaOrigemComercial): Lead {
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
			null,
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
		)
	}

	get origem(): OrigemDoLead | null {
		return this.origemComercial.origem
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
		if (this.clienteId) throw new BaseError<DomainErrors>('RESPONSAVEL_E_DO_CLIENTE')
		this.responsavel = new Id(corretorId)
	}

	get estado(): EstadoLead {
		return this.estadoAtual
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
