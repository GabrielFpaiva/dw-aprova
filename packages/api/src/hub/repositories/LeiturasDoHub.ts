import type { EstadoCivil } from '@cliente/enums'
import type { PreferenciaAndar } from '@estoque/enums'
import type { EtapaFinanceiro } from '@financeiro/enums'
import type { vistaDoFinanceiro } from '@financeiro/usecases/schemas'
import { ResultadoAnaliseCredito } from '@financiamento/enums'
import type {
	ColunaDaEsteira,
	ContratoLido,
	ConversaDaDuda,
	FiltroDaEsteira,
	PessoaDaEquipe,
	PessoaLida,
	PrazosDaEsteira,
} from '@hub/objects'
import type { EstadoInteresse } from '@interesse/enums'
import { ESTADOS_NA_FILA_DO_GERENTE, OrigemDoLead, TriagemDoLead } from '@lead/enums'
import type { etapaNegociacao, etapaProcesso } from '@shared/db/drizzle/schema'
import type {
	CanalPedido,
	CanalResposta,
	EnvioResposta,
	EstadoPedido,
	MeioConfirmacao,
	MotivoRecusa,
	TipoEventoPedido,
	TipoPedido,
} from '@titular/enums'
import type { PaginaLida } from './paginacao'

/**
 * O "Avançar para…" e o "Voltar para…" nas telas da gerente (21/12): os destinos de cada direção, os que pedem o envio
 * feito por fora e quem o forçar avisa de fato (revisão da #441). O schema é o `DestinosDoForcarSchema`.
 */
export interface DestinosDoForcarLidos {
	avancar: string[]
	voltar: string[]
	pedemEnvio: string[]
	avisados: ('CORRETOR' | 'CORRESPONDENTE')[]
	/**
	 * Por que não há destino (segunda revisão da #441): a correção aberta com o corretor, que o forçar recusa para todos
	 * os lados. Ausente quando nada bloqueia.
	 */
	bloqueio?: 'CORRECAO_EM_ABERTO'
}

/** A etapa crua da negociação — a B08 decide os botões por ela, não pela `situacao` derivada. */
export type EtapaDaNegociacaoLida = (typeof etapaNegociacao.enumValues)[number]

/**
 * G01 · Busca global da navbar. Quem busca decide o alcance: o corretor, a carteira dele (clientes
 * e negociações); o correspondente, os processos das negociações atribuídas a ele; o Gerente, tudo.
 */
export type RecorteDaBusca =
	| { papel: 'CORRETOR'; id: string }
	| { papel: 'CORRESPONDENTE'; id: string }
	| { papel: 'GERENTE' }

/** Um grupo da busca: até o limite, e se ficou gente de fora. */
export interface GrupoDaBusca<T> {
	itens: T[]
	temMais: boolean
}

export interface BuscaGlobalLida {
	clientes: GrupoDaBusca<{
		id: string
		nome: string
		/** Mascarado (`•••.482.•••-••`): a busca acha pelos dígitos, mas nunca devolve o CPF inteiro. */
		cpf: string
		/** A unidade da negociação mais recente, se houver. */
		unidade: string | null
		/** Quem cuida da carteira; o corretor lê o próprio nome. */
		corretor: string | null
	}>
	negociacoes: GrupoDaBusca<{
		id: string
		clienteId: string
		cliente: string
		cpf: string
		unidade: string
		etapa: EtapaDaNegociacaoLida
		corretor: string
	}>
	processos: GrupoDaBusca<{
		id: string
		negociacaoId: string
		cliente: string
		cpf: string
		unidade: string
		etapa: (typeof etapaProcesso.enumValues)[number]
	}>
}

/**
 * As consultas das telas do Hub: do Gerente, do corretor e do correspondente. Uma por tela, cada uma devolvendo a
 * tela pronta. É o lado de leitura: nenhuma entidade, nenhuma escrita — ver
 * docs/superpowers/specs/2026-09-21-hub-admin-leitura-design.md.
 *
 * Não há Mock: a leitura é a consulta SQL, e um mock provaria o mock.
 */
/** A régua da fila do Gerente mora no lead: o envio da task 63 confere a mesma lista. */
export const ESTADOS_DA_FILA = ESTADOS_NA_FILA_DO_GERENTE
export type EstadoNaFila = (typeof ESTADOS_DA_FILA)[number]

export const ETAPAS_COMERCIAIS = [
	'SEM_NEGOCIACAO',
	'INTERESSE_RECEBIDO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
	'NEGOCIACAO_INICIADA',
	'FINANCIAMENTO',
	'INCONFORME',
	'CONFORME',
	'CONTRATO_ASSINADO',
	// a entrega registrada na B08 (task 12); antes da task 41 o cliente seguia "Contrato assinado"
	'IMOVEL_ENTREGUE',
] as const
export type EtapaComercial = (typeof ETAPAS_COMERCIAIS)[number]

/**
 * As abas da carteira repartem as etapas: todo cliente cai em exatamente uma. O entregue fica com o
 * contrato assinado (task 41): todo entregue assinou, e o selo da linha diz qual é.
 */
export const ABAS_DA_CARTEIRA = {
	EM_NEGOCIACAO: ['NEGOCIACAO_INICIADA'],
	FINANCIAMENTO: ['FINANCIAMENTO', 'INCONFORME', 'CONFORME'],
	CONTRATO_ASSINADO: ['CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE'],
	SEM_NEGOCIACAO: ['SEM_NEGOCIACAO', 'INTERESSE_RECEBIDO', 'VISITA_AGENDADA', 'UNIDADE_ESCOLHIDA'],
} as const satisfies Record<string, readonly EtapaComercial[]>
export type AbaDaCarteira = keyof typeof ABAS_DA_CARTEIRA

/**
 * A etiqueta do crédito na carteira (task 72, a partir da 65), só na etapa "Financiamento": o processo que
 * espera a análise de crédito (documentos recebidos) e o crédito não aprovado (o processo encerrou, a
 * negociação não). Um campo à parte, e não uma etapa nova: o site de antes lê a etapa por um mapa sem
 * fallback, e uma etapa que ele não conhece derrubaria a A03 e a B04.
 */
export const CREDITOS_NA_CARTEIRA = ['AGUARDANDO_ANALISE', 'NAO_APROVADO'] as const
export type CreditoNaCarteira = (typeof CREDITOS_NA_CARTEIRA)[number]

export interface ClienteNaCarteiraLido {
	id: string
	nome: string
	cpf: string
	unidade: string | null
	corretor: string | null
	correspondente: string | null
	/** O processo em aberto (ou em conformidade) da negociação que decide a etapa: a C02 do correspondente. */
	processoId: string | null
	atualizadoEm: Date
	etapa: EtapaComercial
	/** A etiqueta do crédito (task 72); nula fora do financiamento e sem nada a dizer do crédito. */
	credito: CreditoNaCarteira | null
	/** Com DDD, só dígitos, para o WhatsApp (task 92); nulo sem telefone. */
	whatsapp: string | null
}

/** O recorte da A03: o do correspondente vem do papel; corretor, crédito e busca, dos filtros da tela. */
export interface FiltroDaCarteira {
	aba?: AbaDaCarteira
	correspondenteId?: string
	corretorId?: string
	busca?: string
	/** Task 72: a fila de quem espera a análise de crédito, ou do crédito não aprovado. */
	credito?: CreditoNaCarteira
	/** Task 42: a página, a partir de 1; sem ela, a primeira. */
	pagina?: number
}

export interface CarteiraLida {
	contagem: Record<'TODOS' | AbaDaCarteira, number>
	corretores: { id: string; nome: string }[]
	clientes: ClienteNaCarteiraLido[]
	/** Task 42: o total é o do recorte da lista (aba, filtros e busca), não o da aba. */
	pagina: PaginaLida
}

export const PASSOS_DA_JORNADA = [
	'INTERESSE_RECEBIDO',
	'CONTATO_REALIZADO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
	'NEGOCIACAO_INICIADA',
	'FINANCIAMENTO',
	'CONTRATO_ASSINADO',
	'IMOVEL_ENTREGUE',
] as const

/** Os passos que a negociação aberta direto do cliente pula (28/09): só contam se aconteceram. */
export const PASSOS_OPCIONAIS: ReadonlySet<(typeof PASSOS_DA_JORNADA)[number]> = new Set([
	'CONTATO_REALIZADO',
	'VISITA_AGENDADA',
])

export interface PassoLido {
	passo: (typeof PASSOS_DA_JORNADA)[number]
	estado: 'feito' | 'atual' | 'futuro'
	/** Quando o passo aconteceu; null se não aconteceu ou se não há rastro dele. */
	em: Date | null
	/** O complemento do passo, sem a data ("Reserva do Vale · T2 · 704"). */
	detalhe: string | null
}

export interface PreAnaliseOrfaLida {
	id: string
	correspondentes: { id: string; nome: string; disponivel: boolean }[]
}

export interface DetalheDoClienteLido {
	cliente: {
		id: string
		nome: string
		cpf: string
		telefone: string | null
		/** O número inteiro, para o WhatsApp. Quem decide se sai é o usecase (só o corretor da carteira). */
		telefoneCompleto: string | null
		/** O cadastro tem e-mail; o endereço em si não sai da leitura. */
		temEmail: boolean
		/** `EstadoCivil` de `@cliente/enums`, declarado no cadastro (task 57); nulo sem declaração. */
		estadoCivil: EstadoCivil | null
		/** "É o seu primeiro imóvel?" (task 84); nulo para quem não respondeu. */
		primeiroImovel: boolean | null
		desdeEm: Date
		etapa: EtapaComercial
		/**
		 * A negociação não abre (`exigirCreditoLiberado`), e a B16 não a oferece (anexo B, item 22): o lead
		 * vivo espera a liberação, ou a jornada foi bloqueada pelo bureau antes da task 58. O nome é de
		 * quando o Serasa decidia; fica pelo contrato com o site. Desde a frente 4 da task 29, também a pré-aprovação
		 * do app pendente (`preAprovacaoPendente`), com a identidade ligada.
		 */
		creditoPendente: boolean
		/** O cliente do app ainda não passou da pré-aprovação (task 29, frente 4, decisão 4; plano P5). */
		preAprovacaoPendente: boolean
	}
	contagem: { interesses: number; documentos: number; visitas: number; historico: number }
	/**
	 * Todos os interesses do cliente, sem corte, para o usecase derivar o interesse vivo único (task 106.4).
	 * Não sai na resposta. `empreendimentoId` nulo é o legado sem prédio.
	 */
	interessesParaDerivar: {
		id: string
		empreendimentoId: string | null
		preferenciaAndar: PreferenciaAndar | null
		estado: EstadoInteresse
	}[]
	jornada: PassoLido[]
	responsaveis: { papel: 'CORRETOR' | 'CORRESPONDENTE'; nome: string }[]
	/**
	 * A negociação que conta (a mais recente não cancelada): a B16 do corretor mostra ela na aba
	 * Negociação e tira dela o próximo passo (teste de 28/09). Null sem negociação.
	 */
	negociacaoId: string | null
	/**
	 * Sem negociação que conta, a mais recente cancelada (task 44): as abas dizem que ela foi cancelada,
	 * em vez de "ainda não tem negociação". `id` só para quem a abre, pela mesma régua do `negociacaoId`.
	 */
	negociacaoCancelada: { id: string | null; unidade: string; canceladaEm: Date } | null
	/**
	 * A que conta, quando ficou com o corretor antigo (a troca de carteira não leva a encerrada) e quem lê
	 * não a abre: as abas dizem que ela ficou com ele, em vez de "ainda não tem" (review da task 44).
	 */
	negociacaoDeOutroCorretor: { unidade: string } | null
	/**
	 * A pré-análise aberta e sem correspondente (task 106.5, E-3b), com os correspondentes ativos a quem o Gerente a
	 * atribui, por nome; `disponivel` falso é só informação (os documentos esperam). Nulo sem órfã, e sempre para o
	 * corretor (`corretorId`): atribuir é do Gerente.
	 */
	preAnaliseOrfa: PreAnaliseOrfaLida | null
	/**
	 * O imóvel do cliente. Task 93 (reunião de 08/10): sem unidade, só o empreendimento, a preferência de andar e
	 * o valor dele; os campos da unidade ficam nulos (eles só existem no que veio de antes).
	 */
	unidade: {
		empreendimentoId: string
		empreendimento: string
		preferenciaAndar: string | null
		bloco: string | null
		numero: string | null
		andar: number | null
		quartos: number | null
		metragem: string | null
		valor: string | null
		estado: string | null
	} | null
}

export const SITUACOES_DA_NEGOCIACAO = [
	'INICIADA',
	'DOCUMENTOS',
	'SIMULACAO',
	'AGUARDANDO_ASSINATURA',
	'FINANCIAMENTO',
	'INCONFORME',
	'CONFORME',
	/** A análise de crédito recusou ou condicionou (task 65). */
	'CREDITO_NAO_APROVADO',
	'TROCA_SOLICITADA',
	'CANCELAMENTO_SOLICITADO',
	'CONTRATO_ASSINADO',
	'ENTREGUE',
	'CANCELADA',
] as const
export type SituacaoDaNegociacao = (typeof SITUACOES_DA_NEGOCIACAO)[number]

export interface NegociacaoNaListaLida {
	id: string
	clienteId: string
	cliente: string
	unidade: string
	corretor: string
	/** Nulo sem unidade e sem o valor do empreendimento informado (task 93). */
	valor: string | null
	atualizadoEm: Date
	situacao: SituacaoDaNegociacao
}

export interface DetalheDaNegociacaoLido {
	negociacao: NegociacaoNaListaLida & { iniciadaEm: Date }
	jornada: PassoLido[]
	/** Task 93: sem unidade, os campos dela ficam nulos e vale a preferência de andar. */
	unidade: {
		empreendimentoId: string
		empreendimento: string
		preferenciaAndar: string | null
		bloco: string | null
		numero: string | null
		andar: number | null
		quartos: number | null
		metragem: string | null
		desdeEm: Date
	}
}

/**
 * A linha do processo; a última é a conformidade (em conformidade ou não). A análise de crédito
 * (task 65) vem entre os documentos e a simulação; o crédito não aprovado para nela.
 */
export const ETAPAS_DO_PROCESSO = [
	'DOCUMENTOS_RECEBIDOS',
	'ANALISE_CREDITO',
	'SIMULACAO',
	'AGUARDANDO_ASSINATURA',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'CONFORME',
] as const

/**
 * As abas da fila de financiamentos e as etapas do processo que cada uma junta. "Simulação" junta o
 * crédito aprovado, que espera a simulação, e a simulação que espera o aceite: são as duas etapas que
 * aceitam simulação nova (`etapaAceitaSimulacao`), e o "Nova simulação" da navbar lê esta aba. Os
 * documentos recebidos esperam a análise de crédito (task 65).
 */
export const ABAS_DE_FINANCIAMENTO = {
	DOCUMENTOS: ['DOCUMENTOS_RECEBIDOS'],
	SIMULACAO: ['ANALISE_CREDITO', 'SIMULACAO'],
	ASSINATURA: ['AGUARDANDO_ASSINATURA'],
	ENVIADO: ['DOCUMENTACAO_ENVIADA'],
	EM_ANALISE: ['EM_ANALISE'],
	INCONFORME: ['INCONFORME'],
} as const satisfies Record<string, readonly EtapaDoProcessoAtual[]>
export type AbaDeFinanciamento = keyof typeof ABAS_DE_FINANCIAMENTO

export interface FilaDeProcessosLida {
	indicadores: {
		abertos: number
		diasMediosEmAnalise: number
		emPendencia: number
		pendenciasAbertas: number
		conformesNoMes: number
		contratosNoMes: number
	}
	contagem: Record<'TODOS' | AbaDeFinanciamento, number>
	/** Task 42: o total é o do recorte da lista (aba e busca). */
	pagina: PaginaLida
	processos: {
		id: string
		cliente: string
		unidade: string
		correspondente: string | null
		protocolo: string | null
		paradoDesdeEm: Date
		/** A etapa do processo, ou AGUARDANDO_TROCA quando a negociação tem troca pendente. */
		etapa: string
		/** Com DDD, só dígitos, para o WhatsApp (task 92); nulo sem telefone. */
		clienteWhatsapp: string | null
	}[]
}

/** Uma das oito etapas do processo, com a data em que a trilha a viu. C02 e B08 desenham a régua. */
export interface EtapaDoProcessoLida {
	etapa: (typeof ETAPAS_DO_PROCESSO)[number]
	estado: 'feito' | 'atual' | 'futuro'
	em: Date | null
	/**
	 * A etapa que a gerente pulou no "Avançar para…" (pedido da Jhulyenne, 21/12) e que nenhum evento registrou depois:
	 * feita por fora, registrada pela gerente. Ausente (falso) nas outras.
	 */
	porFora?: boolean
}

export const ESTADOS_DE_UNIDADE = [
	'DISPONIVEL',
	'EM_NEGOCIACAO',
	'RESERVADA',
	'VENDIDA',
	'BLOQUEADA',
] as const
export type EstadoDeUnidade = (typeof ESTADOS_DE_UNIDADE)[number]

export const SITUACOES_DO_EMPREENDIMENTO = ['PUBLICADO', 'PRE_LANCAMENTO'] as const
export type SituacaoDoEmpreendimento = (typeof SITUACOES_DO_EMPREENDIMENTO)[number]

export interface EstoqueLido {
	indicadores: {
		unidades: number
		disponiveis: number
		emNegociacao: number
		reservadas: number
		vendidasNoMes: number
		vendidasNoTotal: number
	}
	empreendimentos: {
		id: string
		nome: string
		unidades: number
		disponiveis: number
		emNegociacao: number
		reservadas: number
		vendidas: number
		bloqueadas: number
		publicado: boolean
		/** O valor do prédio (task 93), de onde saem simulação, VGV e comissão; null até o Gerente informar. */
		valor: string | null
		/** As chaves cruas da galeria; quem assina a capa é o usecase, que tem o storage. */
		galeria: string[]
	}[]
	bloqueadas: { id: string; unidade: string; motivo: string | null; desdeEm: Date }[]
}

export interface UnidadesLidas {
	empreendimento: { id: string; nome: string; publicado: boolean }
	contagem: Record<'TODAS' | EstadoDeUnidade, number>
	unidades: {
		id: string
		bloco: string
		numero: string
		andar: number
		quartos: number
		metragem: string
		valor: string
		estado: EstadoDeUnidade
		/** Decidido aqui: bloqueada libera, disponível bloqueia, o resto não admite nada. */
		acao: 'BLOQUEAR' | 'LIBERAR' | null
	}[]
}

export const ABAS_DA_EQUIPE = [
	'CORRETORES',
	'CORRESPONDENTES',
	'ADMINISTRADORES',
	'FINANCEIRO',
	'DESATIVADOS',
] as const
export type AbaDaEquipe = (typeof ABAS_DA_EQUIPE)[number]

export const ACOES_DA_EQUIPE = [
	'REDISTRIBUIR',
	'PERMISSOES',
	'DESATIVAR',
	'REATIVAR',
	'REENVIAR_CONVITE',
] as const

export interface EquipeLida {
	indicadores: {
		corretoresAtivos: number
		corretoresSemLeadNaSemana: number
		correspondentesAtivos: number
		cargaMediaDoCorrespondente: number
		convitesPendentes: number
		conviteMaisAntigoEm: Date | null
	}
	contagem: Record<'TODOS' | AbaDaEquipe, number>
	pessoas: {
		id: string
		nome: string
		email: string
		papel: string
		/** Clientes na carteira (corretor) ou processos abertos (correspondente); null para os demais. */
		carga: number | null
		/** O último evento da auditoria de que a pessoa é autora: atividade, não login (item 8 das decisões de 29/09). */
		ultimaAtividadeEm: Date | null
		/** Com DDD, só dígitos (task 92); nulo para quem ainda não informou e para o convite pendente. */
		whatsapp: string | null
		situacao: 'ATIVO' | 'SOBRECARREGADO' | 'DESATIVADO' | 'CONVITE_PENDENTE'
		acoes: (typeof ACOES_DA_EQUIPE)[number][]
	}[]
}

export interface TrilhaLida {
	/** O de antes da task 42, igual a `pagina.total`: o site de antes do deploy ainda lê este. */
	total: number
	pagina: PaginaLida
	/** As opções de "Todas as pessoas": quem agiu no período, sem o recorte de pessoa. */
	autores: { id: string; nome: string }[]
	eventos: {
		id: string
		em: Date
		acao: string
		entidade: string
		entidadeId: string
		autor: string | null
		papel: string | null
		cliente: string | null
		dados: Record<string, unknown>
	}[]
}

/**
 * O "Todos os eventos" da A12 (task 20): cada categoria junta as entidades de um assunto. Entidade
 * fora daqui (dispositivo, notificação) só aparece em "Todos os eventos" — a trilha não esconde.
 */
export const CATEGORIAS_DA_TRILHA = {
	/** `pre_analise`: a atribuição do Gerente dá ao correspondente os documentos do onboarding (task 106.5, E-3b). */
	DOCUMENTOS: ['documento', 'documento_personalizado', 'pre_analise'],
	FINANCIAMENTO: ['processo_caixa', 'simulacao'],
	/** O pós-conformidade (prefeitura, nota, pagamento), do módulo `financeiro` (task 68). */
	FINANCEIRO: ['financeiro'],
	NEGOCIACOES: ['negociacao', 'solicitacao'],
	/** `prova_de_vida`: a confirmação de identidade do app, no celular (task 29, frente 4). */
	CLIENTES_E_LEADS: ['cliente', 'lead', 'jornada', 'consulta_serasa', 'prova_de_vida'],
	INTERESSES_E_VISITAS: ['interesse', 'visita'],
	IMOVEIS: ['empreendimento', 'unidade'],
	EQUIPE: ['usuario', 'convite', 'regra_operacional', 'chave_da_duda'],
	TITULAR: ['pedido_titular'],
} as const satisfies Record<string, readonly string[]>
export type CategoriaDaTrilha = keyof typeof CATEGORIAS_DA_TRILHA

export interface FiltroDaTrilha {
	de: Date
	ate: Date
	autorId?: string
	/** O papel gravado no evento, em qualquer um destes (o Gerente de hoje e os admins de antes). */
	papeis?: readonly string[]
	categoria?: CategoriaDaTrilha
	/** Cliente (nome ou dígitos do CPF) ou unidade ("Reserva do Vale · T2 · 704"), por trecho. */
	busca?: string
	/** Task 42: a página, a partir de 1; sem ela, a primeira. */
	pagina?: number
}

/**
 * As telas do correspondente (C01–C07) — ver
 * docs/superpowers/specs/2026-09-22-hub-correspondente-design.md. Toda leitura aqui é
 * recortada por `negociacao.correspondente_id`: o que não é dele não existe (null → 404).
 */
export const SITUACOES_DO_CORRESPONDENTE = [
	/** Documentos recebidos: a análise de crédito espera o correspondente ou o Gerente (task 65). */
	'ANALISAR_CREDITO',
	'SIMULAR',
	'AGUARDANDO_ASSINATURA',
	'ENVIAR',
	'EM_ANALISE',
	'INCONFORME',
] as const
export type SituacaoDoCorrespondente = (typeof SITUACOES_DO_CORRESPONDENTE)[number]

export const ACOES_DA_VISAO_GERAL = [
	'CADASTRAR_SIMULACAO',
	'REGISTRAR_ENVIO',
	'REGISTRAR_CONFORMIDADE',
	'ABRIR',
] as const

/** Um item da fila do dia da B01: tudo que espera uma ação do corretor, numa lista só. */
export interface ItemDaFilaDoCorretor {
	tipo:
		| 'LEAD_SEM_CONTATO'
		| 'INTERESSE_NOVO'
		| 'UNIDADE_ESCOLHIDA'
		| 'DOCUMENTO_DEVOLVIDO'
		/** O pedido de documento personalizado ainda sem arquivo (task 89). */
		| 'DOCUMENTO_PEDIDO'
		| 'VISITA_AMANHA'
		| 'VISITA_A_CONFIRMAR'
		| 'CLIENTE_NOVO'
		/** O follow-up mensal que venceu (task 71). */
		| 'FOLLOW_UP'
	clienteId: string
	cliente: string
	/** "Interesse em Reserva do Vale · T2 · 704 · aguardando seu retorno" */
	detalhe: string
	/** Desde quando espera; na visita, quando ela começa. */
	desdeEm: Date
	href: string
}

export interface VisaoGeralDoCorretorLida {
	/** `novosNoPeriodo`: os que entraram nos últimos `dias` do seletor da B01. */
	clientes: { total: number; novosNoPeriodo: number }
	negociacoes: { ativas: number; aguardandoCaixa: number }
	/** `total` é a fila inteira; `fila` traz só as primeiras. */
	precisaDeVoce: { total: number; vencendoHoje: number }
	fila: ItemDaFilaDoCorretor[]
}

/** Os estados que a fila do corretor (B02) mostra — inclui o encerrado, que ele pode reabrir. */
export const ESTADOS_DA_FILA_DO_CORRETOR = [...ESTADOS_DA_FILA, 'SEM_POSSIBILIDADE'] as const
export type EstadoNaFilaDoCorretor = (typeof ESTADOS_DA_FILA_DO_CORRETOR)[number]

export interface LeadDoCorretorLido {
	id: string
	/** Nulo no lead da captura de que ele é responsável (task 63). */
	clienteId: string | null
	cliente: string
	/**
	 * Já mascarado: "•••.318.•••-••". Vazio no lead da captura: o site de antes da task 63 faz `cpf.replace`
	 * na busca, e o `null` o quebrava (review da #189).
	 */
	cpf: string
	/** O WhatsApp que a pessoa deixou na captura; o lead com cliente tem o contato no cliente. */
	telefone: string | null
	/**
	 * Sempre null desde a task 58: o único motivo era o do bureau ("Crédito reprovado na consulta"), que
	 * saiu do fluxo. Fica pelo contrato com o site.
	 */
	motivoDoBloqueio: string | null
	/** Desde quando o lead espera este corretor. */
	esperandoDesdeEm: Date
	estado: EstadoNaFilaDoCorretor
	/** De onde veio e o que foi anotado no "Novo lead" (`OrigemDoLead`); o lead do app não tem. */
	origem: string | null
	observacao: string | null
	/** O encerrado não se libera: primeiro volta para a fila (B02, coluna AÇÕES). */
	podeLiberar: boolean
	/** O "Encerrar" da B02: a máquina de estados do lead deixa ir a `SEM_POSSIBILIDADE` (`Lead.TRANSICOES`). */
	podeEncerrar: boolean
	/**
	 * Para onde o botão "Registrar" leva este lead, ou null quando o domínio não tem para onde —
	 * hoje `EM_AVALIACAO`, que só sai por liberação ou encerramento (`Lead.TRANSICOES`). O pen
	 * desenha "Registrar" nessa linha; ver a lacuna na spec.
	 */
	proximoContato: EstadoNaFilaDoCorretor | null
}

/** O recorte da lista da B02 que não mexe na contagem das abas (task 121). */
export interface ListaDeLeadsDoCorretor {
	/** Trecho do nome ou dígitos do CPF, como na A02. */
	busca?: string
	/** Só este lead (task 130.7). */
	lead?: string
	/** 10 por página, a partir de 1; sem ela, a primeira. */
	pagina?: number
	/** Só ordena a lista, pela entrada do lead; sem ela, o mais parado primeiro. */
	ordem?: OrdemDaFila
}

export interface LeadsDoCorretorLidos {
	/** A contagem das abas, sempre da fila inteira — a aba escolhida não a encolhe. */
	contagem: Record<'TODOS' | EstadoNaFilaDoCorretor, number>
	/** Task 121: o total é o da aba e da busca. */
	pagina: PaginaLida
	leads: LeadDoCorretorLido[]
	/** Os envios do Gerente esperando o aceite dele (task 63), o que vence primeiro no topo. */
	enviados: EnvioParaOCorretor[]
}

/**
 * A etapa de um cliente na carteira do corretor (B04): a mesma da A03 mais os refinamentos que o
 * pen pede — ver `carteiraDe` em `DrizzleLeiturasDoCorretor`. `SIMULACAO_PRONTA` é da simulação por
 * PDF (spec `2026-09-24-simulacao-pdf-caixa-design.md`, §5): o processo vivo está em `SIMULACAO`.
 */
export const ETAPAS_DO_CLIENTE = [
	...ETAPAS_COMERCIAIS,
	'SEM_CONTATO',
	'TROCA_SOLICITADA',
	'DOCUMENTOS',
	'SIMULACAO_PRONTA',
] as const
export type EtapaDoCliente = (typeof ETAPAS_DO_CLIENTE)[number]

/** As abas da B04 repartem a carteira inteira: todo cliente cai em exatamente uma. */
export const ABAS_DA_CARTEIRA_DO_CORRETOR = {
	EM_NEGOCIACAO: [
		'NEGOCIACAO_INICIADA',
		'SIMULACAO_PRONTA',
		'FINANCIAMENTO',
		'INCONFORME',
		'CONFORME',
		'TROCA_SOLICITADA',
		'CONTRATO_ASSINADO',
		// task 41: com o contrato assinado, por não haver aba melhor; é cliente dele e fica na carteira
		'IMOVEL_ENTREGUE',
	],
	AGUARDANDO_DOCUMENTO: ['DOCUMENTOS'],
	SEM_NEGOCIACAO: [
		'SEM_NEGOCIACAO',
		'SEM_CONTATO',
		'INTERESSE_RECEBIDO',
		'VISITA_AGENDADA',
		'UNIDADE_ESCOLHIDA',
	],
} as const satisfies Record<string, readonly EtapaDoCliente[]>
export type AbaDaCarteiraDoCorretor = keyof typeof ABAS_DA_CARTEIRA_DO_CORRETOR

export interface ClienteDoCorretorLido {
	id: string
	nome: string
	/** Já mascarado. */
	cpf: string
	/** "Reserva do Vale · T2 · 704"; null quando não há unidade em jogo. */
	unidade: string | null
	/** null enquanto ninguém do financiamento pegou o caso. */
	correspondente: string | null
	atualizadoEm: Date
	etapa: EtapaDoCliente
	/** Completo: é a carteira dele (WhatsApp). */
	telefone: string | null
	/** A negociação que decide a etapa, para o selo abrir a B08; null sem ela ou se é de outro corretor. */
	negociacaoId: string | null
	/** A etiqueta do crédito (task 72), a mesma da A03; nula fora da etapa "Financiamento". */
	credito: CreditoNaCarteira | null
}

export interface CarteiraDoCorretorLida {
	contagem: Record<'TODOS' | AbaDaCarteiraDoCorretor, number>
	clientes: ClienteDoCorretorLido[]
	/** Task 42: o total é o do recorte da lista (aba, etapa e busca), não o da aba. */
	pagina: PaginaLida
}

export const ESTADOS_DO_INTERESSE = [
	'RECEBIDO',
	'CONTATO_REALIZADO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
	'CONVERTIDO',
	'NAO_SELECIONADO',
] as const
export type EstadoDoInteresse = (typeof ESTADOS_DO_INTERESSE)[number]

export interface InteresseDoCorretorLido {
	id: string
	clienteId: string
	cliente: string
	/** "Vista Norte · T1 · 1104" — a tela junta metragem e valor, que são formato de apresentação. */
	unidade: string
	/** Task 93: o interesse novo não tem unidade; tem a preferência de andar, e o valor é o do empreendimento. */
	unidadeId: string | null
	preferenciaAndar: string | null
	/** Decimal, como o banco guarda: "61.00" e "281000.00". Sem unidade, sem metragem. */
	metragem: string | null
	valor: string | null
	/** Desde quando o interesse espera este corretor. */
	desdeEm: Date
	estado: EstadoDoInteresse
	/** A visita viva deste interesse, que é o que a B11 reagenda e a B13 cancela. */
	visita: { id: string; inicioEm: Date; fimEm: Date; local: string } | null
}

export interface InteressesDoCorretorLidos {
	/** Quantos ainda esperam o primeiro contato — o "4 novos" do cabeçalho. */
	novos: number
	/** As opções do seletor de empreendimento: os da fila dele, sem o recorte do filtro. */
	empreendimentos: { id: string; nome: string }[]
	interesses: InteresseDoCorretorLido[]
}

/**
 * As abas de leitura do cliente (D05, B16) e da negociação (B08): interesses, visitas e histórico.
 * O recorte diz de quem é a aba — o cliente inteiro ou uma negociação dele.
 */
export type RecorteDaAba = { clienteId: string } | { negociacaoId: string }

export interface InteresseDoClienteLido {
	id: string
	/** "Reserva do Vale · T2 · 704" */
	unidade: string
	/** Task 93: sem unidade, a preferência de andar e o valor do empreendimento. */
	unidadeId: string | null
	preferenciaAndar: string | null
	metragem: string | null
	valor: string | null
	estado: EstadoDoInteresse
	desdeEm: Date
	atualizadoEm: Date
	/** Quem atendeu (copiado no nascimento); null quando o cliente ainda não tinha carteira. */
	corretor: string | null
}

export const ESTADOS_DA_VISITA = ['AGENDADA', 'REALIZADA', 'NAO_COMPARECEU', 'CANCELADA'] as const

export interface VisitaLida {
	id: string
	unidade: string
	inicioEm: Date
	fimEm: Date
	local: string
	estado: (typeof ESTADOS_DA_VISITA)[number]
	/** O motivo do cancelamento ou do desfecho, quando houve. */
	motivo: string | null
	/** Quantas vezes foi remarcada (`visita_historico`). */
	remarcacoes: number
	corretor: string | null
}

export interface HistoricoLido {
	/** Todos os eventos do recorte — a contagem da aba; a lista traz os mais recentes. */
	total: number
	eventos: (Omit<TrilhaLida['eventos'][number], 'cliente'> & {
		autorTipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
	})[]
}

export interface OpcaoDeNegociacaoLida {
	interesseId: string
	/** Task 93: o interesse novo não tem unidade; tem a preferência de andar, e o valor é o do empreendimento. */
	unidadeId: string | null
	preferenciaAndar: string | null
	/** "Reserva do Vale · T2 · 411", ou "Reserva do Vale · Térreo" sem unidade */
	unidade: string
	andar: number | null
	quartos: number | null
	/** Decimal, como o banco guarda — a tela decide como escrever m² e R$. */
	metragem: string | null
	valor: string | null
	/**
	 * Se dá para escolher **agora**. É informação, não garantia: quem decide é `IniciarNegociacao`,
	 * dentro da transação, e a corrida perdida é o que a B12 mostra.
	 */
	disponivel: boolean
	/** Por que não dá: "Em negociação com outro cliente", "Bloqueada"… null quando dá. */
	motivo: string | null
}

export interface NovaNegociacaoLida {
	clienteId: string
	cliente: string
	/** O cliente do app ainda não passou da pré-aprovação (task 29, frente 4; plano P5). */
	preAprovacaoPendente: boolean
	opcoes: OpcaoDeNegociacaoLida[]
}

/** O bloco "Financiamento" da B08: o que o correspondente registrou, visto pelo corretor. */
/**
 * Os marcos da etapa de assinatura (task 03), como as telas os leem: quando cada um aconteceu e o nome
 * de quem liberou o formulário. Nulos até o registro, e no processo de antes da task.
 */
export interface AssinaturaLida {
	aceiteEm: Date | null
	formularioEm: Date | null
	formularioPor: string | null
	entrevistaEm: Date | null
	assinadoEm: Date | null
	/** O corretor registrou o assinado subindo o PDF (task 88): o correspondente baixa o arquivo. */
	assinadoComArquivo: boolean
	/** A renda declarada do cliente tem parte informal: a entrevista é marco deste processo. */
	pedeEntrevista: boolean
}

export interface FinanciamentoDaNegociacaoLido {
	/** O processo vivo — "Registrar contrato assinado" chama por ele. */
	processoId: string
	correspondente: string | null
	/** Com DDD, só dígitos, para o WhatsApp entre corretor e correspondente (task 92); nulo sem número. */
	correspondenteWhatsapp: string | null
	etapa: EtapaDoProcessoAtual
	/** O envio ao banco registrado (a data; o feito por fora pode não ter protocolo): o contrato forçado não grava outro. */
	enviado: boolean
	/** Decimais da simulação vigente; null quando ainda não houve uma. */
	parcelaEstimada: string | null
	entrada: string | null
	atualizadoEm: Date
	/** A vigente (`registrada_em desc, id desc`): "Ver PDF" e "Baixar PDF" chamam por ela. */
	/** `dataSimulacao` (aaaa-mm-dd) é o dia que a Caixa simulou: dá o nome do PDF baixado na B08. */
	simulacao: { id: string; registradaEm: Date; dataSimulacao: string | null; temPdf: boolean } | null
	/**
	 * "Não está em conformidade" passado ao corretor e ainda não corrigido: é a tarefa dele. Ele
	 * marca como corrigido por `PATCH /processos-caixa/:id/retornos/:retornoId/resolucao`.
	 */
	inconformidade: { retornoId: string; texto: string; criadaEm: Date } | null
	/**
	 * A análise de crédito registrada (task 65); null antes dela e no processo aberto antes da task.
	 * A condição só no condicionado.
	 */
	credito: CreditoLido | null
	/** Os marcos da etapa de assinatura (task 03). */
	assinatura: AssinaturaLida
}

/** A análise de crédito como as telas a leem: o resultado, a condição, quando e o nome de quem. */
export interface CreditoLido {
	resultado: 'APROVADO_30' | 'APROVADO_25' | 'RECUSADO' | 'CONDICIONADO'
	condicao: string | null
	em: Date
	por: string
	/** O texto que o correspondente escreveu na análise (task 96); null sem ele. */
	descricao: string | null
	/** A análise tem print para baixar (task 96). O arquivo só sai pelo download, com evento. */
	temPrint: boolean
}

/**
 * A etapa do processo como ela é, inclusive a inconforme e o crédito não aprovado — que encerra o
 * processo, mas segue no painel da B08 para o corretor ler o resultado (task 65).
 */
export type EtapaDoProcessoAtual = (typeof ETAPAS_DO_PROCESSO)[number] | 'INCONFORME' | 'CREDITO_NAO_APROVADO'

/** A pendência aberta com o corretor: hoje só documento devolvido tem essa forma no domínio. */
export interface PendenciaDoCorretorLida {
	documentoId: string
	/** Quem devolveu; null quando o rastro não diz. */
	criadaPor: string | null
	criadaEm: Date
	texto: string
}

/**
 * Uma "etapa personalizada" (task 67, decisão 9): a anotação que corretor ou correspondente escreveu
 * na linha do tempo da negociação. `papel` é o de quem escreveu, naquele dia.
 */
export interface AnotacaoLida {
	id: string
	texto: string
	em: Date
	autor: string
	papel: string
}

/**
 * A06 com o que o correspondente registrou: o Gerente lê assim (D06 e as abas Negociação e Financiamento
 * da D05), só leitura. A B08 é esta mesma leitura recortada na carteira, mais o telefone.
 */
export interface NegociacaoComFinanciamentoLida extends DetalheDaNegociacaoLido {
	etapa: EtapaDaNegociacaoLida
	financiamento: FinanciamentoDaNegociacaoLido | null
	pendencia: PendenciaDoCorretorLida | null
	/**
	 * Os tipos obrigatórios que ainda faltam para a "documentação anexada", com a regra da
	 * sinalização (`documentacaoQueFalta`). Vazio, o B08 oferece sinalizar; senão, leva à B09. Na
	 * assinatura, também a segunda leva e o `ESTADO_CIVIL`, que o envio ao banco cobra (task 105).
	 */
	documentacaoQueFalta: string[]
	/**
	 * Tudo o que falta é da segunda leva (`soDaSegundaLeva`): o próximo passo do corretor fala dela por isto, e não
	 * pela etapa, porque a renda trocada na assinatura abre vaga na primeira (review do Codex na #297).
	 */
	faltaSoASegundaLeva: boolean
	/** As anotações da linha do tempo, da mais antiga para a mais nova; a tela as intercala nas etapas. */
	anotacoes: AnotacaoLida[]
	/**
	 * O pós-conformidade (task 68), como `GET /negociacoes/:id/financeiro` o devolve; null antes da
	 * conformidade. O painel "Financeiro" da B08 e da A06 (task 69) lê daqui.
	 */
	financeiro: FinanceiroLido | null
}

/** O financeiro de uma negociação, na forma da rota do módulo (`vistaDoFinanceiro`). */
export type FinanceiroLido = ReturnType<typeof vistaDoFinanceiro>

/**
 * As abas da fila do financeiro (task 69): as cinco etapas, mais "em aberto" (todas menos a encerrada),
 * que é a fila sem filtro.
 */
export type AbaDoFinanceiro = 'EM_ABERTO' | `${EtapaFinanceiro}`

/**
 * `GET /financeiros` · a fila de quem registra o financeiro (Gerente e financeiro, task 69). Sem a
 * negociação cancelada depois da conformidade, cujo financeiro não anda.
 */
export interface FilaDoFinanceiroLida {
	contagem: Record<AbaDoFinanceiro, number>
	itens: {
		negociacao: { id: string; clienteId: string; cliente: string; unidade: string; corretor: string }
		financeiro: FinanceiroLido
	}[]
}

/** Os números das abas Documentos e Visitas da B08; cada um conta o que a lista da aba mostra. */
export type ContagemDaNegociacaoLida = {
	documentos: number
	visitas: number
}

/**
 * O que a B08 oferece ao corretor além dos botões que ela deduz da etapa crua. Hoje só a simulação
 * (task 66): sai da mesma regra que o `RegistrarSimulacao` cobra (`etapaAceitaSimulacao`), e a tela
 * só mostra o botão quando a API diz que ele cabe.
 */
export const ACOES_DA_NEGOCIACAO_DO_CORRETOR = [
	'CADASTRAR_SIMULACAO',
	/** O formulário que o correspondente liberou, para imprimir e levar ao cliente (task 03). */
	'BAIXAR_FORMULARIO',
	/** A entrevista da renda informal feita (task 03): só com renda informal, uma vez por aceite. */
	'REGISTRAR_ENTREVISTA',
	/**
	 * O formulário assinado, com o PDF (task 88): com o formulário liberado, até alguém registrar o
	 * assinado — quem registra primeiro (ele ou o correspondente) fecha o marco.
	 */
	'REGISTRAR_ASSINADO',
] as const

/**
 * O que a A06 do Gerente (e a D05, que embute a B08 em leitura) oferece: a análise de crédito, que é
 * dele e do correspondente (task 65, decisão 7), e o registro da próxima etapa do financeiro, que é dele
 * e do financeiro (task 69, quando `financeiroAnda`). O resto da A06 segue só leitura.
 */
export const ACOES_DA_NEGOCIACAO_DO_GERENTE = [
	'REGISTRAR_ANALISE_DE_CREDITO',
	/** Junto da análise: o diálogo aceita o print e a descrição (task 96), como em `ACOES_DO_PROCESSO`. */
	'ANEXOS_DA_ANALISE',
	'REGISTRAR_FINANCEIRO',
] as const
export type AcaoDaNegociacaoDoGerente = (typeof ACOES_DA_NEGOCIACAO_DO_GERENTE)[number]

/** A A06 do Gerente: a leitura sem o telefone, mais a ação que é dele. */
/** A venda congelada no contrato (task 70); dinheiro e percentual em texto com duas casas. */
export interface VendaLida {
	vgv: string
	contratoAssinadoEm: Date
	comissaoPercentual: string | null
	comissao: string | null
}

export interface NegociacaoDoGerenteLida extends NegociacaoComFinanciamentoLida {
	acoes: AcaoDaNegociacaoDoGerente[]
	venda: VendaLida | null
	/**
	 * O aviso de desistência que o Gerente ainda não tratou (task 35): com ele, a A06 oferece "Manter venda".
	 * Só em `CONTRATO_ASSINADO`; nulo sem aviso, ou com o último já mantido.
	 */
	avisoDeDesistencia: AvisoDeDesistenciaLido | null
}

export interface AvisoDeDesistenciaLido {
	/** O id do aviso: o "Manter venda" o manda de volta, e a API recusa se outro estiver pendente. */
	id: string
	motivo: string
	/** O nome de quem avisou, como a trilha guardou. */
	corretor: string
	avisadoEm: Date
}
export type AcaoDaNegociacaoDoCorretor = (typeof ACOES_DA_NEGOCIACAO_DO_CORRETOR)[number]

/** O último aviso de desistência (task 44): quando, por quem, e se foi quem lê. */
export interface DesistenciaAvisadaLida {
	em: Date
	por: string
	peloLeitor: boolean
}

export interface NegociacaoDoCorretorLida extends NegociacaoComFinanciamentoLida {
	/** Completo, para o WhatsApp. */
	telefone: string | null
	contagem: ContagemDaNegociacaoLida
	acoes: AcaoDaNegociacaoDoCorretor[]
	desistenciaAvisada: DesistenciaAvisadaLida | null
}

export interface VisaoGeralDoCorrespondenteLida {
	/** As opções do seletor: os empreendimentos dos processos abertos dele, sem o recorte. */
	empreendimentos: { id: string; nome: string }[]
	indicadores: {
		/** `analisar`: documentos recebidos, esperando a análise de crédito (task 65). */
		esperamVoce: { analisar: number; simular: number; enviar: number }
		emAnalise: { total: number; maisAntigoDesdeEm: Date | null }
		pendencias: { total: number; paradasHaMaisDe3Dias: number }
	}
	/** Todos os processos abertos dele; `processos` traz só os primeiros. */
	total: number
	processos: {
		id: string
		cliente: string
		unidade: string
		protocolo: string | null
		paradoDesdeEm: Date
		etapa: string
		situacao: SituacaoDoCorrespondente
		acao: (typeof ACOES_DA_VISAO_GERAL)[number]
	}[]
	/**
	 * As pré-análises abertas com ele (task 106.5, C-E17), a que espera há mais tempo primeiro. `documentos` são os do
	 * onboarding aguardando a revisão dele; `aguardando` é a contagem.
	 */
	preAnalises: {
		clienteId: string
		cliente: string
		abertaEm: Date
		aguardando: number
		documentos: { id: string; tipo: string; situacao: SituacaoDeDocumentoLida }[]
	}[]
}

export const ACOES_DO_PROCESSO = [
	/** A análise de crédito, com os documentos recebidos (task 65). */
	'REGISTRAR_ANALISE_DE_CREDITO',
	/**
	 * Junto da análise: o diálogo dela aceita o print e a descrição (task 96). É o sinal para a tela, que
	 * com a API de antes (sem as rotas do print) não oferece os campos.
	 */
	'ANEXOS_DA_ANALISE',
	'REGISTRAR_CONFORMIDADE',
	/** "Pedir correção ao corretor" e a C05 em não conforme: cabe mesmo com correção aberta. */
	'REGISTRAR_INCONFORMIDADE',
	'CADASTRAR_SIMULACAO',
	/** O formulário em branco para o cliente assinar (task 03): até o assinado chegar, troca o arquivo. */
	'LIBERAR_FORMULARIO',
	/** O formulário assinado chegou em mãos (task 03): só com o formulário liberado. */
	'REGISTRAR_ASSINADO_RECEBIDO',
	'REGISTRAR_ENVIO',
	'AVANCAR_ETAPA',
	'REENVIAR',
	/**
	 * A volta à simulação depois do aceite (task 87): o banco mudou as condições. Fica escondida na C02,
	 * e não no "O que fazer agora": é a correção do fluxo, não o próximo passo dele.
	 */
	'REFAZER_SIMULACAO',
	/** O PDF assinado que o corretor subiu (task 88), para o correspondente mandar ao banco. */
	'BAIXAR_ASSINADO',
	/**
	 * Só para a gerente, que faz no lugar do corretor (pedido da Jhulyenne, 21/12): o aceite da simulação, a entrevista
	 * da renda informal e o contrato assinado. O correspondente nunca recebe.
	 */
	'REGISTRAR_ACEITE',
	'REGISTRAR_ENTREVISTA',
	'REGISTRAR_CONTRATO',
	/**
	 * O envio feito por fora pela gerente, sem protocolo (revisão da #441): quem tem o processo completa depois. Só no
	 * processo vivo, com envio e sem protocolo.
	 */
	'REGISTRAR_PROTOCOLO',
	/**
	 * O "Corrigido" da gerente no lugar do corretor (segunda revisão da #441): com a correção aberta, o forçar recusa
	 * (`CORRECAO_EM_ABERTO`), e a C02 dela não tinha como fechá-la.
	 */
	'MARCAR_CORRIGIDO',
] as const
export type AcaoDoProcesso = (typeof ACOES_DO_PROCESSO)[number]

export type SituacaoDeDocumentoLida = 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO'

export interface SimulacaoLida {
	id: string
	registradaEm: Date
	registradaPor: string
	valorUnidade: string
	rendaConsiderada: string
	entrada: string
	subsidio: string
	valorFinanciado: string
	prazoMeses: number
	parcelaEstimada: string
	/** Só a mais recente. */
	vigente: boolean
}

export interface ProcessoDoCorrespondenteLido {
	processo: {
		id: string
		cliente: string
		protocolo: string | null
		etapa: string
		naEtapaDesdeEm: Date
		unidade: string
		/** O corretor da negociação. */
		corretor: string
		/**
		 * Com DDD, só dígitos, para o WhatsApp (task 92, reunião de 08/10): o contato rápido com o cliente
		 * e com o corretor. Nulos sem número cadastrado.
		 */
		clienteWhatsapp: string | null
		corretorWhatsapp: string | null
	}
	contagem: { documentos: number; simulacoes: number; retornos: number }
	etapas: {
		etapa: (typeof ETAPAS_DO_PROCESSO)[number]
		estado: 'feito' | 'atual' | 'futuro'
		em: Date | null
	}[]
	complemento: {
		documentos: { quantidade: number; ultimoAnexadoPor: string | null }
		simulacao: { parcelaEstimada: string } | null
		/** `banco` e `bancoNome` (task 33): para onde a documentação foi; nulos antes do envio. */
		envio: {
			protocolo: string | null
			enviadoEm: Date | null
			banco: string | null
			bancoNome: string | null
		}
		analise: { desdeEm: Date | null; ultimoRetornoEm: Date | null }
		/** A análise de crédito registrada (task 65); null antes dela e no processo de antes da task. */
		credito: CreditoLido | null
		/** Os marcos da etapa de assinatura (task 03). */
		assinatura: AssinaturaLida
	}
	acoes: AcaoDoProcesso[]
	/** O limite de arquivo da G05, em MB: a C04 escreve "PDF · até N MB". */
	limiteDeArquivoMb: number
	simulacoes: SimulacaoLida[]
	retornos: {
		id: string
		tipo: 'CONFORMIDADE' | 'INCONFORMIDADE'
		abrePendencia: boolean
		descricao: string
		recebidoEm: Date
		resolvidoEm: Date | null
	}[]
	/** `nome`: o do documento personalizado (task 89), que a tela escreve no lugar do tipo; nulo nos outros. */
	documentos: {
		id: string
		tipo: string
		situacao: SituacaoDeDocumentoLida
		enviadoEm: Date
		nome: string | null
	}[]
	/** Os pedidos de documento personalizado ainda sem arquivo (task 89). */
	pedidos: {
		id: string
		nome: string
		descricao: string
		pedidoEm: Date
		pedidoPor: string | null
		/** Task 97: quem lê pediu e ninguém anexou nada, nem um envio parado; a C02 oferece "Cancelar pedido". */
		podeCancelar: boolean
	}[]
	/** Se a C02 oferece "Pedir documento": só com a negociação viva (task 89). */
	podePedirDocumento: boolean
	/** A negociação do processo: as anotações são dela, e o "Adicionar etapa" escreve nela. */
	negociacaoId: string
	/** A negociação ainda ativa: encerrada, não recebe anotação (`NEGOCIACAO_ENCERRADA`). */
	podeAnotar: boolean
	anotacoes: AnotacaoLida[]
	/** O financeiro que este processo abriu na conformidade (task 68); o correspondente só lê. */
	financeiro: FinanceiroLido | null
	/**
	 * Só na leitura da gerente: para onde o "Avançar para…" e o "Voltar para…" levam o processo agora
	 * (`destinosDoForcar`), os que pedem o envio e quem é avisado. Ausente para o correspondente.
	 */
	forcar?: DestinosDoForcarLidos
	/** Só para a gerente: o correspondente da negociação, nulo sem um, e a quem ela pode atribuir o processo. */
	correspondente?: { id: string; nome: string } | null
	correspondentes?: { id: string; nome: string }[]
}

/**
 * C04 aberta pelo corretor (task 66): o recorte da C02 que a C04 usa, e a negociação, para o corretor
 * voltar à B08 dele depois de salvar.
 */
export interface SimulacaoDoCorretorLida {
	processo: {
		id: string
		negociacaoId: string
		cliente: string
		protocolo: string | null
		unidade: string
	}
	acoes: AcaoDaNegociacaoDoCorretor[]
	/** O limite de arquivo da G05, em MB: "PDF · até N MB". */
	limiteDeArquivoMb: number
	simulacoes: SimulacaoLida[]
}

export interface DocumentoEmRevisaoLido {
	id: string
	tipo: string
	situacao: SituacaoDeDocumentoLida
	cliente: string
	/** Null quando o próprio cliente enviou pelo app. */
	anexadoPor: string | null
	origem: 'APP' | 'WHATSAPP'
	enviadoEm: Date
	tamanhoBytes: number
	nomeArquivo: string
	tentativa: number
	/** Quando a tentativa anterior do mesmo tipo foi devolvida; null na 1ª tentativa. */
	anteriorDevolvidaEm: Date | null
	/** O processo dele para esse cliente, para o "voltar"; null se não houver processo. */
	processoId: string | null
	/** O nome e a descrição do documento personalizado (task 89); nulos nos tipos da lista. */
	nome: string | null
	descricao: string | null
}

export interface DisponibilidadeLida {
	disponivel: boolean
	processosAtivos: number
	maiorCarga: boolean
	concluidosNoMes: number
	mediaConcluidosDaEquipe: number
	tempoMedioDeAnaliseDias: number | null
	equipe: { id: string; nome: string; processos: number; voce: boolean }[]
}

/** As abas da `A15`. "Abertos" inclui os que aguardam o titular; a aba dele é o recorte. */
export const ABAS_DE_PEDIDOS = ['TODOS', 'ABERTOS', 'AGUARDANDO_TITULAR', 'RESPONDIDOS', 'RECUSADOS'] as const
export type AbaDePedidos = (typeof ABAS_DE_PEDIDOS)[number]

export interface FiltroDePedidos {
	aba?: AbaDePedidos
	tipo?: TipoPedido
	/** Nome (contém), CPF (os dígitos, exatos) ou telefone (8 dígitos ou mais, contidos; task 75). */
	busca?: string
}

export interface PedidoNaFilaLido {
	id: string
	titular: string | null
	ehLead: boolean
	tipo: TipoPedido
	canal: CanalPedido
	recebidoEm: Date
	/** Dias civis até o vencimento, em Fortaleza; negativo é vencido. Nulo se pausado ou encerrado. */
	diasRestantes: number | null
	pausado: boolean
	estado: EstadoPedido
	respostaEmail: EnvioResposta | null
}

export interface FilaDePedidosLida {
	indicadores: {
		abertos: number
		aguardandoTitular: number
		vencemEmAte3Dias: number
		proximoVencimento: Date | null
		respondidosNoMes: number
		recusadosNoMes: number
	}
	abas: Record<AbaDePedidos, number>
	pedidos: PedidoNaFilaLido[]
}

/**
 * Um titular achado pela busca do "Registrar pedido" (A15.1): o cliente, ou o lead da página de captura sem
 * cliente (task 75), que não tem CPF — o WhatsApp é o que o identifica.
 */
export interface TitularLido {
	clienteId: string | null
	leadId: string | null
	nome: string | null
	/** Mascarado; nulo no lead da captura. */
	cpf: string | null
	/** Só no lead da captura: o WhatsApp que ele deixou, que é como quem atende o reconhece. */
	telefone: string | null
	ehLead: boolean
}

export interface SituacaoDoTitularLida {
	/** A negociação ativa; nula quando não há. */
	negociacao: { id: string; etapa: string } | null
	/** O processo mais recente da negociação ativa na Caixa. */
	processo: { id: string; etapa: string; protocolo: string | null } | null
	/** Alguma negociação do titular chegou ao contrato assinado — ativa ou já entregue. */
	contratoAssinado: boolean
	/** O corretor da negociação ativa, ou o da carteira quando não há negociação. */
	corretor: string | null
	correspondente: string | null
}

export interface CopiaLida {
	geradaEm: Date
	expiraEm: Date
	/** Passou da guarda: a rotina já apagou, ou vai apagar na próxima rodada. */
	expirada: boolean
	secoes: number
	arquivos: number
	bytes: number
}

export interface DetalheDoPedidoLido {
	pedido: {
		id: string
		tipo: TipoPedido
		canal: CanalPedido
		estado: EstadoPedido
		descricao: string
		recebidoEm: Date
		venceEm: Date
		diasRestantes: number | null
		meioConfirmacao: MeioConfirmacao | null
		motivoRecusa: MotivoRecusa | null
		respostaEmail: EnvioResposta | null
		respostaCanal: CanalResposta | null
		registradoPor: string | null
		encerradoEm: Date | null
	}
	titular: {
		/** Um dos dois: o cliente, ou o lead da página de captura sem cliente (task 75). */
		clienteId: string | null
		leadId: string | null
		nome: string | null
		/** Mascarado; nulo no lead da captura. */
		cpf: string | null
		email: string | null
		telefone: string | null
		endereco: string | null
		ehLead: boolean
		/** O titular, um lead sem cliente, foi apagado (D-35). */
		apagado: boolean
		/** Há negociação ativa: a correção avisa o correspondente e o corretor dela (`avisadosDaCorrecao`). */
		negociacaoAtiva: boolean
		/**
		 * Onde o titular está no negócio — é com isso que quem atende justifica uma recusa (negociação
		 * em andamento, processo na Caixa, contrato com guarda). Só leitura.
		 */
		situacao: SituacaoDoTitularLida
	}
	/** Só em "com quem compartilhamos": o texto fixo que o diálogo de resposta já traz preenchido. */
	respostaSugerida: string | null
	/**
	 * Só em pedido `ELIMINACAO` e `COPIA`: as conversas com a Duda ligadas ao lead do titular (`ligadas`), que a eliminação apaga
	 * e a cópia traz (D-33), e as do mesmo WhatsApp que não são de cliente nenhum (`soltas`), que ficam e não entram na cópia: o
	 * telefone sozinho não prova que são dele (review da #419).
	 */
	conversasDaDuda: { ligadas: number; soltas: number } | null
	/**
	 * Só em pedido `COPIA`, depois da primeira geração: o painel "Cópia dos dados" da `A16`. As
	 * contagens vêm do último `COPIA_GERADA`; o link nunca — ele não existe fora do e-mail.
	 */
	copia: CopiaLida | null
	historico: {
		id: string
		tipo: TipoEventoPedido
		em: Date
		autor: string | null
		texto: string | null
		dados: Record<string, unknown>
	}[]
}

/**
 * A visão geral do Gerente (spec do Hub sem admin, "Telas › Gerente"; fase 2D). No lugar da A01: sem fila
 * de troca e cancelamento, que deixaram de ser pedido. O que pede o Gerente hoje.
 */
export interface VisaoGeralDoGerenteLida {
	equipe: { corretoresAtivos: number; correspondentesAtivos: number; convitesPendentes: number }
	/** Pedidos de acesso ao documento depois do prazo (decisão 12): a única solicitação que sobrou. */
	liberacoes: {
		id: string
		negociacaoId: string
		cliente: string
		solicitante: string
		motivo: string
		criadaEm: Date
	}[]
	/** "Cliente quer desistir" (decisão 7a), enquanto a negociação segue em `CONTRATO_ASSINADO`. */
	desistencias: {
		negociacaoId: string
		cliente: string
		corretor: string
		motivo: string
		avisadaEm: Date
	}[]
	/** Os da A15 que vencem em até 3 dias, vencidos inclusive. */
	pedidosDoTitular: PedidoNaFilaLido[]
}

/** O recorte da fila de leads do Gerente (task 53): o corretor recorta tudo; estado e busca, só a lista. */
/**
 * O filtro da triagem na A02 (task 72): o resultado gravado (`TriagemDoLead`), o lead que ninguém triou
 * ainda (`NAO_TRIADO`, delegado ou não) e a delegação viva a um correspondente (`DELEGADA`, triado ou não).
 */
export const FILTROS_DE_TRIAGEM = [
	TriagemDoLead.NOME_LIMPO,
	TriagemDoLead.NOME_SUJO,
	TriagemDoLead.NOME_LIMPAVEL,
	TriagemDoLead.CARTA_COM_OUTRO_CORRESPONDENTE,
	TriagemDoLead.OUTRO,
	'NAO_TRIADO',
	'DELEGADA',
] as const satisfies readonly (TriagemDoLead | 'NAO_TRIADO' | 'DELEGADA')[]
export type FiltroDeTriagem = (typeof FILTROS_DE_TRIAGEM)[number]

/**
 * O filtro da atribuição na A02 (task 72, a partir da 63): `SEM_CORRETOR` é o lead que espera o Gerente
 * enviar (sem responsável e sem envio aguardando — o recusado e o expirado voltaram para ele);
 * `AGUARDANDO_ACEITE`, o que tem envio no prazo, seja o primeiro envio ou um "Redistribuir". Com a task 76,
 * os outros estados do último envio: `ACEITO`, `EXPIRADO` e `RECUSADO` — os dois últimos com a janela de
 * 24 h que a linha da A02 já usa (`ENVIO_NA_LINHA`, em `envioDoLead.ts`).
 */
export const FILTROS_DE_ATRIBUICAO = [
	'SEM_CORRETOR',
	'AGUARDANDO_ACEITE',
	'ACEITO',
	'EXPIRADO',
	'RECUSADO',
] as const
export type FiltroDeAtribuicao = (typeof FILTROS_DE_ATRIBUICAO)[number]

/** O filtro da origem do lead na A02 (task 76): cada origem do "Novo lead" e o lead sem origem. */
export const FILTROS_DE_ORIGEM = [...Object.values(OrigemDoLead), 'SEM_ORIGEM'] as const
export type FiltroDeOrigem = (typeof FILTROS_DE_ORIGEM)[number]

/**
 * O filtro do crédito na A02 (task 76): o resultado da última análise de crédito do cliente do lead (task
 * 65). O lead em recuperação não tem negociação viva, então a etiqueta da carteira (`AGUARDANDO_ANALISE`,
 * `NAO_APROVADO`) não se aplica: o que ele carrega é o resultado que a análise deixou.
 */
export const FILTROS_DE_CREDITO_DO_LEAD = Object.values(ResultadoAnaliseCredito)
export type FiltroDeCreditoDoLead = ResultadoAnaliseCredito

/**
 * A ordem da A02 (task 95, reunião de 08/10) e da B02 (botão "Mais recentes / Mais antigos", pedido de 17/11).
 * Sem ordem, a de sempre: na A02, os vencendo o prazo primeiro, do mais parado, depois o mais antigo; na B02, o
 * mais parado primeiro. `RECENTES`: o lead que entrou por último primeiro (`created_at`), sem olhar o prazo nem a
 * última mudança de estado. `ANTIGOS`: o inverso, o que entrou primeiro no topo.
 */
export const ORDENS_DA_FILA = ['RECENTES', 'ANTIGOS'] as const
export type OrdemDaFila = (typeof ORDENS_DA_FILA)[number]

/**
 * O recorte "vencendo o prazo" da A02 (125-D): o `CONTATO_PENDENTE` parado há mais que o prazo da G05, o mesmo
 * fragmento do indicador `vencendoOPrazo`. Parâmetro separado do `estado`, que ele substitui.
 */
export const FILTROS_DE_PRAZO = ['VENCENDO'] as const
export type FiltroDePrazo = (typeof FILTROS_DE_PRAZO)[number]

export interface FiltroDosLeadsDoGerente {
	/** Com `prazo`, o `estado` é ignorado (125-D, L-5). */
	estado?: EstadoNaFila
	/** 125-D: recorta só a lista (e o `pagina.total`); a contagem e os indicadores não mudam. */
	prazo?: FiltroDePrazo
	corretorId?: string
	busca?: string
	triagem?: FiltroDeTriagem
	atribuicao?: FiltroDeAtribuicao
	/** Task 76. */
	origem?: FiltroDeOrigem
	credito?: FiltroDeCreditoDoLead
	/** Task 95: só ordena a lista; não recorta a contagem nem os indicadores. */
	ordem?: OrdemDaFila
	/** Task 121: 10 por página, a partir de 1; sem ela, a primeira. */
	pagina?: number
}

/**
 * A02 · Leads para recuperar, na visão do Gerente (task 53): a fila da imobiliária inteira, só leitura.
 * Os estados são os da A02 — o encerrado (`SEM_POSSIBILIDADE`) é do corretor, que o reabre na B02.
 */
export interface LeadsDoGerenteLidos {
	/** Task 121: o total é o do recorte da lista (aba, busca e filtros). */
	pagina: PaginaLida
	indicadores: {
		naFila: number
		/** Criados nos últimos 7 dias, entre os da fila. */
		novosNaSemana: number
		contatoPendente: number
		/** Em `CONTATO_PENDENTE` há mais que o prazo da G05 (`lead_sem_contato_dias`). */
		vencendoOPrazo: number
		/** `RECUPERADO` com `liberado_em` no mês civil. */
		recuperadosNoMes: number
		/** % de `RECUPERADO` entre os que já passaram do contato. */
		recuperadosSobreContatados: number
	}
	/** O prazo da G05 que a leitura usou, para a tela dizer "vencendo o prazo de N dias". */
	prazoDeContatoDias: number
	/** Sempre do recorte do corretor inteiro: a aba e a busca não a encolhem. */
	contagem: Record<'TODOS' | EstadoNaFila, number>
	/** As opções do filtro: os corretores ativos e os inativos que ainda têm lead na fila. */
	corretores: { id: string; nome: string }[]
	/** Para quem delegar a triagem (task 62): os correspondentes ativos. */
	correspondentes: { id: string; nome: string }[]
	/** Os vencendo o prazo primeiro, do mais parado; depois o mais antigo primeiro. Com `RECENTES` (task 95), o
	 * que entrou por último primeiro; com `ANTIGOS`, o que entrou primeiro. Até 50. */
	leads: {
		id: string
		/** Nulo no lead da captura (task 60), que chega antes do CPF. */
		clienteId: string | null
		/** O nome do cliente, ou o que a pessoa deixou na captura. */
		cliente: string
		/** Já mascarado: "•••.318.•••-••". Nulo no lead da captura. */
		cpf: string | null
		/** O inteiro, só enquanto a triagem está aberta (alterações de 06/10); o diálogo de triagem o mostra. */
		cpfParaTriar: string | null
		/**
		 * O responsável: o corretor dono da carteira (`cliente.corretor_id`) ou, no lead da captura, o que
		 * aceitou o envio (`lead.responsavel_id`, task 63); null sem nenhum dos dois.
		 */
		corretor: string | null
		/** O id do responsável: a escolha do "Enviar" (task 63) não o oferece, que o envio recusaria. */
		corretorId: string | null
		/** Sem fonte no domínio — a mesma lacuna da A02 e da B02. */
		motivoDoBloqueio: null
		/** Desde a última mudança de estado, como na B02. */
		esperandoDesdeEm: Date
		estado: EstadoNaFila
		vencendoOPrazo: boolean
		/** De onde o lead veio (`OrigemDoLead`), do "Novo lead" do Hub; o lead do app não tem. */
		origem: string | null
		/**
		 * O último envio ao corretor (task 63), quando não foi aceito: aguardando (com o prazo), recusado ou
		 * expirado, pelo relógio da leitura. O aceito não vem: o corretor dele já é o `corretor` da linha. O
		 * recusado e o expirado saem 24 h depois do fim, ou antes se quem o recebeu é o responsável de hoje
		 * (review da #189, `ENVIO_NA_LINHA`).
		 */
		envio: EnvioNaFilaDoGerente | null
		/**
		 * Sem envio da gerente aguardando: o "Enviar" da A02 (o `EnviarLead` recusaria com `ENVIO_EM_ANDAMENTO`). O da
		 * distribuição não barra: enviar tira o lead dela na hora (decisão de 22/12).
		 */
		podeEnviar: boolean
		/**
		 * O que a gerente faz no lugar do corretor desde 21/12 (pedido da Jhulyenne), pela mesma régua da B02: o
		 * próximo contato, o "Sem possibilidade" e o "Liberar" da jornada travada.
		 */
		proximoContato: EstadoNaFilaDoCorretor | null
		podeEncerrar: boolean
		podeLiberar: boolean
		/** Os destinos do "Avançar para…" e do "Voltar para…" (`destinosDoForcarDoLead`) e quem é avisado. */
		forcar: DestinosDoForcarLidos
		/** A etapa de agora veio do "Avançar para…" da gerente, sem contato registrado depois: feita por fora. */
		porFora: boolean
		/**
		 * O lead da captura sem envio aguardando: o "Vincular ao cliente" da A02 (task 75), a mesma régua do
		 * `VincularLeadAoCliente`. Falso no lead que já tem cliente.
		 */
		podeVincular: boolean
		/**
		 * Só no lead da captura: o cliente com o mesmo WhatsApp, como sugestão (task 75). O Gerente confirma que é
		 * a mesma pessoa; o número igual pode ser de outra da família.
		 */
		mesmoWhatsApp: { clienteId: string; nome: string } | null
		/** O WhatsApp, só dígitos (task 62): o do cliente, ou o que a pessoa deixou na captura. */
		telefone: string | null
		/** A triagem (task 62): nula enquanto ninguém triou. */
		triagem: TriagemDoLead | null
		triagemDescricao: string | null
		/** O correspondente com quem a triagem está; nulo quando está com o Gerente. */
		triagemDelegadaA: { id: string; nome: string } | null
	}[]
	/**
	 * Os corretores e as outras gerentes ativos, para o "Enviar lead" (task 63; a gerente aceita no modo corretor, task
	 * 118): a tela busca por nome ou e-mail neles.
	 */
	paraEnviar: { id: string; nome: string; email: string }[]
	/** A gerente que pede (task 118), quando ativa: a que a tela oferece como "para mim" no envio. */
	voce: { id: string; nome: string; email: string } | null
	/** O prazo de cada envio esperando o aceite dela, o que vence primeiro antes (task 118): ela aceita no modo corretor. */
	enviosParaVoce: Date[]
}

export const SITUACOES_DO_ENVIO_NA_FILA = ['AGUARDANDO', 'RECUSADO', 'EXPIRADO'] as const

export interface EnvioNaFilaDoGerente {
	situacao: (typeof SITUACOES_DO_ENVIO_NA_FILA)[number]
	/** O nome do corretor para quem foi. */
	corretor: string
	expiraEm: Date
	/**
	 * O envio da distribuição automática (21/12): qual tentativa é e de quantas, para a A02 dizer "com Bruno · 3 min ·
	 * 2 de 3". Nulo no envio da gerente.
	 */
	distribuicao: { tentativa: number; de: number } | null
}

/** Um envio aguardando o aceite do corretor (B02, task 63). */
export interface EnvioParaOCorretor {
	envioId: string
	leadId: string
	/** O nome do cliente, ou o que a pessoa deixou na captura. */
	cliente: string
	origem: string | null
	/** O Gerente que enviou. */
	enviadoPor: string
	expiraEm: Date
	/** O que a pessoa disse à Duda que procura (task 130.7). Sem renda nem restrição: ele ainda não aceitou. */
	procura: string | null
	/** O título do anúncio de onde ela veio (`anuncioDoEnvio`). */
	anuncio: string | null
}

/** Um lead delegado ao correspondente para triar (task 62), no painel da C01. */
export interface TriagemDelegadaLida {
	id: string
	nome: string
	/** Só dígitos; nulo no lead da captura. */
	cpf: string | null
	telefone: string | null
	origem: OrigemDoLead | null
	delegadaEm: Date
	triagem: TriagemDoLead | null
}

/**
 * O desempenho de um corretor no mês (task 73). Dinheiro em texto com duas casas, somado no banco do
 * que o contrato gravou (task 70): nada de refazer a conta de VGV ou comissão.
 */
export interface DesempenhoDoCorretorLido {
	id: string
	nome: string
	ativo: boolean
	/**
	 * O papel dele é CORRETOR, o único que `PUT /metas/:id/:mes` aceita. A venda da Gerente (negociação
	 * que nasceu com ela, task 118) conta no total, mas a linha dela não recebe meta.
	 */
	recebeMeta: boolean
	/** A meta do mês; nula quando o Gerente não definiu. */
	meta: number | null
	/** Negociações com contrato assinado no mês, sem as canceladas depois. */
	vendas: number
	vgv: string
	/** Só a comissão gravada; a venda sem percentual na assinatura conta em `vendasSemComissao`. */
	comissao: string
	vendasSemComissao: number
}

export interface DesempenhoDosCorretoresLido {
	/** `AAAA-MM`. */
	mes: string
	totais: {
		/** A soma das metas definidas. */
		meta: number
		vendas: number
		vgv: string
		comissao: string
		vendasSemComissao: number
	}
	corretores: DesempenhoDoCorretorLido[]
}

/** Os fatos da esteira de leads (task 130.1): `montarEsteira` faz as colunas com eles. */
export interface EsteiraLida {
	pessoas: PessoaLida[]
	contratos: ContratoLido[]
	/** As conversas do Direct em que a Duda respondeu, sem filtro nem mês. */
	duda: ConversaDaDuda[]
	/** O da Duda sai de `painelDaDuda`. */
	noMes: Record<Exclude<ColunaDaEsteira, 'DUDA'>, number>
	/** A soma, ou a do corretor filtrado; nula com filtro de canal ou sem meta no mês. */
	meta: number | null
	corretores: PessoaDaEquipe[]
	prazos: PrazosDaEsteira
	/** Os do "Enviar ao corretor", como na A02 (`LeadsDoGerenteLidos`). */
	paraEnviar: LeadsDoGerenteLidos['paraEnviar']
	voce: LeadsDoGerenteLidos['voce']
}

export abstract class LeiturasDoHub {
	abstract visaoGeralDoGerente(agora: Date): Promise<VisaoGeralDoGerenteLida>
	/** O painel de metas e desempenho (task 73): o mês `AAAA-MM`, já validado. */
	abstract desempenhoDosCorretores(mes: string): Promise<DesempenhoDosCorretoresLido>
	/** A esteira (task 130.1): o mês `AAAA-MM`, já validado. Pessoas e contratos vêm sem o filtro. */
	abstract esteira(agora: Date, mes: string, filtro: FiltroDaEsteira, gerenteId: string): Promise<EsteiraLida>
	/** A aba Duda (task 130.5): as conversas e a chave da gerente. */
	abstract dudaDoGerente(): Promise<{ conversas: ConversaDaDuda[]; ligada: boolean }>
	abstract leadsDoGerente(
		agora: Date,
		filtro: FiltroDosLeadsDoGerente,
		gerenteId: string,
	): Promise<LeadsDoGerenteLidos>
	/** Os leads delegados a este correspondente para triar (task 62), na régua da fila do Gerente. */
	abstract triagensDoCorrespondente(correspondenteId: string): Promise<TriagemDelegadaLida[]>
	/** Com `correspondenteId`, só os clientes cuja negociação é dele (A03 recortada). */
	abstract carteira(filtro: FiltroDaCarteira): Promise<CarteiraLida>
	/** null quando o cliente não existe. */
	/** Com `corretorId`, só o cliente da carteira dele; fora dela é `null`, como se não existisse. */
	/** `travaDoApp`: a identidade ligada, e o cliente do app espera a pré-aprovação (task 29, frente 4). */
	abstract detalheDoCliente(
		id: string,
		corretorId?: string,
		travaDoApp?: boolean,
	): Promise<DetalheDoClienteLido | null>
	/** O id do cliente com esse CPF (só dígitos), ou null. É o que a A14.1 precisa para abrir a A04. */
	abstract clienteIdPorCpf(cpf: string): Promise<string | null>
	/** null quando a negociação não existe. Qualquer carteira: é a leitura do Gerente. */
	abstract detalheDaNegociacao(id: string): Promise<NegociacaoDoGerenteLida | null>
	/** A07. Com `correspondenteId`, só os processos cuja negociação é dele; sem, os de todos (o Gerente). */
	abstract filaDeProcessos(
		agora: Date,
		correspondenteId: string | undefined,
		aba?: AbaDeFinanciamento,
		busca?: string,
		pagina?: number,
	): Promise<FilaDeProcessosLida>
	/** `soPublicados`: o estoque do corretor (B10), sem o pré-lançamento. */
	/** `situacao`: o seletor da A09, que recorta só a lista de empreendimentos. */
	abstract estoque(
		agora: Date,
		soPublicados?: boolean,
		situacao?: SituacaoDoEmpreendimento,
	): Promise<EstoqueLido>
	/** null quando o empreendimento não existe. */
	abstract unidades(empreendimentoId: string, estado?: EstadoDeUnidade): Promise<UnidadesLidas | null>
	abstract equipe(agora: Date, aba?: AbaDaEquipe): Promise<EquipeLida>
	abstract trilha(filtro: FiltroDaTrilha): Promise<TrilhaLida>
	abstract visaoGeralDoCorretor(
		agora: Date,
		corretorId: string,
		dias?: number,
	): Promise<VisaoGeralDoCorretorLida>
	/** `agora`: o relógio dos envios aguardando (task 63). */
	abstract leadsDoCorretor(
		agora: Date,
		corretorId: string,
		estado?: EstadoNaFilaDoCorretor,
		lista?: ListaDeLeadsDoCorretor,
	): Promise<LeadsDoCorretorLidos>
	/** `busca`: trecho do nome ou dígitos do CPF, filtrados no servidor (anexo B, item 33). */
	abstract carteiraDoCorretor(
		corretorId: string,
		aba?: AbaDaCarteiraDoCorretor,
		busca?: string,
		etapa?: EtapaDoCliente,
		pagina?: number,
	): Promise<CarteiraDoCorretorLida>
	/** `encerrados` troca a lista ativa pelos `CONVERTIDO`/`NAO_SELECIONADO` ("Ver encerrados"). */
	abstract interessesDoCorretor(
		corretorId: string,
		encerrados?: boolean,
		empreendimentoId?: string,
	): Promise<InteressesDoCorretorLidos>
	/** null quando o cliente não existe ou, com `corretorId`, não é da carteira dele. */
	abstract interessesDoCliente(
		clienteId: string,
		corretorId?: string,
	): Promise<InteresseDoClienteLido[] | null>
	/** null quando o cliente (ou a negociação) não existe ou, com `corretorId`, não é dele. */
	abstract visitas(recorte: RecorteDaAba, corretorId?: string): Promise<VisitaLida[] | null>
	/** Idem. Os eventos da auditoria do recorte, do mais recente ao mais antigo. */
	abstract historico(recorte: RecorteDaAba, corretorId?: string): Promise<HistoricoLido | null>
	/**
	 * Os eventos do processo, das simulações e dos retornos dele e dos documentos da negociação dele (task 19,
	 * C02). `null` quando o processo não existe ou a negociação não é deste correspondente.
	 */
	abstract historicoDoProcesso(
		processoId: string,
		correspondenteId: string | null,
	): Promise<HistoricoLido | null>
	/** null quando o cliente não existe ou não é da carteira dele. */
	abstract novaNegociacao(
		corretorId: string | undefined,
		clienteId: string,
		travaDoApp?: boolean,
	): Promise<NovaNegociacaoLida | null>
	/** null quando a negociação não existe ou não é dele. */
	abstract negociacaoDoCorretor(corretorId: string, id: string): Promise<NegociacaoDoCorretorLida | null>
	abstract visaoGeralDoCorrespondente(
		agora: Date,
		correspondenteId: string,
		empreendimentoId?: string,
	): Promise<VisaoGeralDoCorrespondenteLida>
	/** null quando o processo não existe ou a negociação dele não é da carteira dele. */
	abstract simulacaoDoCorretor(id: string, corretorId?: string): Promise<SimulacaoDoCorretorLida | null>
	/** null quando o processo não existe ou não é dele. */
	/** `correspondenteId` nulo: a gerente, que lê qualquer processo (e recebe as ações dela). */
	abstract processoDoCorrespondente(
		id: string,
		correspondenteId: string | null,
		leitorId?: string,
	): Promise<ProcessoDoCorrespondenteLido | null>
	/**
	 * null quando o documento não existe ou é de cliente sem negociação com ele. `correspondenteId` nulo: a gerente,
	 * que revê qualquer documento (revisão da #441: o processo sem correspondente ficava sem quem o revisse).
	 */
	abstract documentoEmRevisao(
		id: string,
		correspondenteId: string | null,
	): Promise<DocumentoEmRevisaoLido | null>
	/**
	 * Quem o "Avançar para…" e o "fazer no lugar" da gerente avisam de fato no caso (`avisadosPelaGerente`, a conta da
	 * derivação das notificações): a tela diz só esses (revisão da #441).
	 */
	abstract avisadosPelaGerente(
		onde: { entidade: string; entidadeId: string; clienteId: string | null },
		leitorId: string,
	): Promise<DestinosDoForcarLidos['avisados']>
	abstract disponibilidade(agora: Date, correspondenteId: string): Promise<DisponibilidadeLida>
	abstract filaDePedidosDoTitular(agora: Date, filtro: FiltroDePedidos): Promise<FilaDePedidosLida>
	/** `comLeads`: o site que já sabe mostrar o lead da captura (task 75) o pede; o de antes não. */
	abstract titularesParaPedido(busca: string, comLeads?: boolean): Promise<TitularLido[]>
	abstract detalheDoPedidoDoTitular(agora: Date, id: string): Promise<DetalheDoPedidoLido | null>
	/** Sem `etapa`, os em aberto (task 69). */
	abstract filaDoFinanceiro(etapa?: EtapaFinanceiro): Promise<FilaDoFinanceiroLida>
	/** G01: nome por trecho ou dígitos do CPF (a partir de 3), `limite` por grupo, no recorte de quem busca. */
	abstract buscaGlobal(termo: string, recorte: RecorteDaBusca, limite: number): Promise<BuscaGlobalLida>
}
