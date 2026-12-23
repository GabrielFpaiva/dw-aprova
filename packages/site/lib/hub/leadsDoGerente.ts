import { ORIGENS_DO_LEAD } from './cadastroDeLead'
import { CAMINHOS_DO_GERENTE } from './gerente'
import {
	ORDEM_PADRAO_DOS_LEADS,
	ORDENS_DOS_LEADS,
	type OrdemDosLeads,
	ordemNaUrl,
	rotuloDaOrdem,
} from './ordemDosLeads'
import { TRIAGENS } from './triagem'
/**
 * A fila de leads do Gerente (A02, task 53): o que a tela deriva da leitura e da URL. A aba, o corretor,
 * a busca, a triagem e a atribuição (task 72) moram na URL (`/dwhub/leads/lista?estado=NOVO&triagem=NAO_TRIADO`),
 * como a task 20 faz nas outras listas: recarregar, voltar e mandar o link mantêm o recorte. E vão à API
 * como parâmetro.
 */

/** Os estados da fila do Gerente — os da A02; o encerrado é do corretor, que o reabre na B02. */
export const ESTADOS_DA_FILA_DO_GERENTE = [
	'NOVO',
	'CONTATO_PENDENTE',
	'CONTATO_REALIZADO',
	'EM_AVALIACAO',
	'RECUPERADO',
] as const
export type EstadoNaFilaDoGerente = (typeof ESTADOS_DA_FILA_DO_GERENTE)[number]

/**
 * A aba "Vencendo o prazo" (125-D, D-3). Na URL da tela é a chave das abas, `estado=VENCENDO`; na API é o
 * parâmetro à parte `prazo=VENCENDO`, sem `estado` (`caminhoDosLeadsDoGerente`).
 */
export const ABA_VENCENDO = 'VENCENDO'
export type EstadoDaAbaDosLeads = EstadoNaFilaDoGerente | typeof ABA_VENCENDO

/**
 * O filtro da triagem (task 72): o resultado gravado, "não triado" (delegado ou não) e a delegação viva
 * (triado ou não). A lista e a ordem do `FILTROS_DE_TRIAGEM` da API (`leadsDoGerente.test.ts` compara).
 */
export const TRIAGENS_DA_FILA = [
	...TRIAGENS.map(t => ({ id: t.valor, rotulo: t.rotulo })),
	{ id: 'NAO_TRIADO', rotulo: 'Não triado' },
	{ id: 'DELEGADA', rotulo: 'Delegada a um correspondente' },
] as const
export type TriagemNaFila = (typeof TRIAGENS_DA_FILA)[number]['id']

/**
 * O filtro da atribuição (task 72): "sem corretor" é quem espera o Gerente enviar (sem responsável e sem
 * envio no prazo — o recusado e o expirado voltaram para ele); "aguardando aceite", o envio no prazo. Com a
 * task 76, o estado completo do último envio: aceito, expirado e recusado (os dois últimos enquanto a linha
 * os mostra, 24 h). A lista e a ordem do `FILTROS_DE_ATRIBUICAO` da API (`leadsDoGerente.test.ts` compara).
 */
export const ATRIBUICOES_DA_FILA = [
	{ id: 'SEM_CORRETOR', rotulo: 'Sem corretor' },
	{ id: 'AGUARDANDO_ACEITE', rotulo: 'Aguardando aceite' },
	{ id: 'ACEITO', rotulo: 'Envio aceito' },
	{ id: 'EXPIRADO', rotulo: 'Envio expirado' },
	{ id: 'RECUSADO', rotulo: 'Envio recusado' },
] as const
export type AtribuicaoNaFila = (typeof ATRIBUICOES_DA_FILA)[number]['id']

/** As da task 72, que a API de antes da 76 entende. */
const ATRIBUICOES_DA_72: ReadonlySet<string> = new Set(['SEM_CORRETOR', 'AGUARDANDO_ACEITE'])

/**
 * As opções do seletor de atribuição (review da #197): o aceito, o expirado e o recusado só com a API da task
 * 76, que diz que os aplica pelo mesmo sinal da origem e do crédito (`comOrigemECredito`). A API de antes os
 * descartaria calada, e o filtro escolhido voltaria para "Toda atribuição" sem filtrar nada.
 */
export function atribuicoesDaFila(
	comEstadoDoEnvio: boolean,
): readonly (typeof ATRIBUICOES_DA_FILA)[number][] {
	return comEstadoDoEnvio ? ATRIBUICOES_DA_FILA : ATRIBUICOES_DA_FILA.filter(o => ATRIBUICOES_DA_72.has(o.id))
}

/** O filtro da origem (task 76): as do "Novo lead", na ordem do enum, e o lead sem origem. */
export const ORIGENS_DA_FILA = [
	...ORIGENS_DO_LEAD.map(o => ({ id: o.valor, rotulo: o.rotulo })),
	{ id: 'SEM_ORIGEM', rotulo: 'Sem origem' },
] as const
export type OrigemNaFila = (typeof ORIGENS_DA_FILA)[number]['id']

/**
 * O filtro do crédito (task 76): o resultado da última análise de crédito do cliente do lead (task 65).
 * A lista e a ordem do `ResultadoAnaliseCredito` da API.
 */
export const CREDITOS_DA_FILA = [
	{ id: 'APROVADO_30', rotulo: 'Aprovado (30%)' },
	{ id: 'APROVADO_25', rotulo: 'Aprovado (25%)' },
	{ id: 'RECUSADO', rotulo: 'Recusado' },
	{ id: 'CONDICIONADO', rotulo: 'Condicionado' },
] as const
export type CreditoNaFila = (typeof CREDITOS_DA_FILA)[number]['id']

/**
 * A ordem da lista (task 95, reunião de 08/10; botão "Mais recentes / Mais antigos" de 17/11): a das listas de
 * leads (`ordemDosLeads`). É a API que ordena: a tela só manda a escolha, e sem escolha os mais recentes.
 */
export const ORDENS_DA_FILA = ORDENS_DOS_LEADS
export type OrdemNaFila = OrdemDosLeads

export interface FiltrosDosLeads {
	estado: EstadoDaAbaDosLeads | null
	/** O id do corretor dono da carteira; null é todos. */
	corretor: string | null
	busca: string
	/** Task 72; ausente é todas. */
	triagem?: TriagemNaFila | null
	atribuicao?: AtribuicaoNaFila | null
	/** Task 76; ausentes são todas. */
	origem?: OrigemNaFila | null
	credito?: CreditoNaFila | null
	/** Task 95; ausente é a padrão, os mais recentes (17/11). Não recorta: só ordena a lista. */
	ordem?: OrdemNaFila | null
}

const umaDas = <T extends string>(opcoes: readonly { id: T }[], valor: string | null): T | null =>
	(opcoes.find(o => o.id === valor)?.id as T | undefined) ?? null

/** O que a tela lê da URL: `URLSearchParams` ou o `ReadonlyURLSearchParams` do Next. */
interface ConsultaDaUrl {
	get(chave: string): string | null
}

/** O que a API aceita na busca (`busca: z.string().trim().max(100)`); mais que isso ela recusa. */
const MAXIMO_DA_BUSCA = 100

/**
 * Estado fora da fila fica de fora: a API recusaria (400). Triagem e atribuição que a tela não conhece também
 * (a API as ignora; aqui o seletor não teria o que mostrar). O corretor não é lido: o seletor dele saiu da
 * A02, e o `?corretor=` de um link antigo prenderia a fila sem controle para soltar. O `VENCENDO` é lido aqui, e
 * a tela o desfaz quando a API não recorta por prazo (`abaDaUrl`).
 */
export function lerFiltrosDosLeads(consulta: ConsultaDaUrl): FiltrosDosLeads {
	const estado = consulta.get('estado')
	return {
		estado: ([...ESTADOS_DA_FILA_DO_GERENTE, ABA_VENCENDO] as readonly string[]).includes(estado ?? '')
			? (estado as EstadoDaAbaDosLeads)
			: null,
		corretor: null,
		busca: consulta.get('busca')?.trim() ?? '',
		triagem: umaDas(TRIAGENS_DA_FILA, consulta.get('triagem')),
		atribuicao: umaDas(ATRIBUICOES_DA_FILA, consulta.get('atribuicao')),
		origem: umaDas(ORIGENS_DA_FILA, consulta.get('origem')),
		credito: umaDas(CREDITOS_DA_FILA, consulta.get('credito')),
		ordem: umaDas(ORDENS_DA_FILA, consulta.get('ordem')),
	}
}

/**
 * `naApi`: a ordem vai sempre, a padrão inclusive — a API sem ordem ordena pelo prazo (task 95). Na URL da tela, só
 * a que não é a padrão.
 */
function comFiltros(base: string, filtros: FiltrosDosLeads, naApi: boolean): string {
	const consulta = new URLSearchParams()
	// a aba "Vencendo o prazo" é o `estado=VENCENDO` da URL da tela, e o `prazo=VENCENDO` sem `estado` na API
	if (filtros.estado === ABA_VENCENDO && naApi) consulta.set('prazo', ABA_VENCENDO)
	else if (filtros.estado) consulta.set('estado', filtros.estado)
	if (filtros.corretor) consulta.set('corretor', filtros.corretor)
	const busca = filtros.busca.trim().slice(0, MAXIMO_DA_BUSCA)
	if (busca) consulta.set('busca', busca)
	if (filtros.triagem) consulta.set('triagem', filtros.triagem)
	if (filtros.atribuicao) consulta.set('atribuicao', filtros.atribuicao)
	if (filtros.origem) consulta.set('origem', filtros.origem)
	if (filtros.credito) consulta.set('credito', filtros.credito)
	const ordem = filtros.ordem ?? ORDEM_PADRAO_DOS_LEADS
	if (naApi || ordemNaUrl(ordem)) consulta.set('ordem', ordem)
	const texto = consulta.toString()
	return texto ? `${base}?${texto}` : base
}

/**
 * O texto do campo de busca quando a busca da URL muda (o "voltar" do navegador). A URL guarda a busca
 * aparada: se ela é a mesma do campo, o campo fica como está, com o espaço que a pessoa acabou de digitar.
 */
export const textoDoCampoDeBusca = (atual: string, daUrl: string) => (atual.trim() === daUrl ? atual : daUrl)

/** O caminho da A02 (`GET /hub/dono/leads` neste deploy, ver `CAMINHOS_DO_GERENTE`) com o recorte escolhido. */
export const caminhoDosLeadsDoGerente = (filtros: FiltrosDosLeads) =>
	comFiltros(CAMINHOS_DO_GERENTE.leads, filtros, true)

/** A URL da tela com o recorte escolhido. */
export const rotaDosLeads = (filtros: FiltrosDosLeads) => comFiltros('/dwhub/leads/lista', filtros, false)

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export interface IndicadoresDosLeads {
	naFila: number
	novosNaSemana: number
	contatoPendente: number
	vencendoOPrazo: number
	recuperadosNoMes: number
	recuperadosSobreContatados: number
}

/** Um trecho da linha de indicadores: o número em negrito e o rótulo ao lado. */
export interface TrechoDosIndicadores {
	numero: string
	rotulo: string
	/** O "vencendo o prazo" com algum lead: o número é vermelho (D-pen, 125-D). Com zero, nada vence e não alarma. */
	urgente: boolean
}

/**
 * A linha de indicadores da A02 (125-D, C-20), como no pen (LrjjM): "34 na fila · 8 novos esta semana · 4 vencendo o
 * prazo · 19 recuperados no mês (56%)". Os trechos, na ordem; o separador "·" é da tela. Os números são os da leitura.
 */
export function indicadoresEmLinha(
	i: Pick<
		IndicadoresDosLeads,
		'naFila' | 'novosNaSemana' | 'vencendoOPrazo' | 'recuperadosNoMes' | 'recuperadosSobreContatados'
	>,
): TrechoDosIndicadores[] {
	return [
		{ numero: String(i.naFila), rotulo: 'na fila', urgente: false },
		{
			numero: String(i.novosNaSemana),
			rotulo: `${i.novosNaSemana === 1 ? 'novo' : 'novos'} esta semana`,
			urgente: false,
		},
		{ numero: String(i.vencendoOPrazo), rotulo: 'vencendo o prazo', urgente: i.vencendoOPrazo > 0 },
		{
			numero: String(i.recuperadosNoMes),
			rotulo: `${i.recuperadosNoMes === 1 ? 'recuperado' : 'recuperados'} no mês (${i.recuperadosSobreContatados}%)`,
			urgente: false,
		},
	]
}

/** O subtítulo do painel diz a ordem aplicada e, na de sempre, o prazo que a G05 tem agora. */
export const subtituloDaFila = (prazoDias: number, ordem: OrdemNaFila | null = null) =>
	ordem
		? `${rotuloDaOrdem(ordem)} primeiro`
		: `Vencendo o prazo de ${plural(prazoDias, 'dia', 'dias')} primeiro, depois o mais antigo`

/** O que a leitura diz que aplicou da triagem e da atribuição (`recorte`, task 72). */
export interface RecorteDosLeads {
	triagem: string | null
	atribuicao: string | null
	/** Task 76; a API da 72 não manda: sem os dois campos, a tela não oferece a origem nem o crédito. */
	origem?: string | null
	credito?: string | null
	/** Task 95; a API de antes da 95 não manda: sem o campo, a tela não oferece a ordem. */
	ordem?: string | null
	/**
	 * 125-D (D-3): `'VENCENDO'` ou nulo. O que conta é a **chave**: a API de antes já manda o `recorte` (com as chaves
	 * acima) e não sabe recortar por prazo (`recortaPorPrazo`).
	 */
	prazo?: string | null
}

/**
 * Se a API sabe recortar a lista por prazo, e então a aba "Vencendo o prazo" existe (125-D, C-21, L-6). O sinal é a
 * **chave** `prazo` no `recorte`, não o `recorte`: a API de antes o manda sem ela, e a aba mostraria uma lista inteira
 * como se fosse a dos vencendo.
 */
export const recortaPorPrazo = (recorte: RecorteDosLeads | undefined): boolean =>
	recorte !== undefined && 'prazo' in recorte

/**
 * A aba que a tela mostra para o `estado` da URL: `estado=VENCENDO` com a API de antes (sem a chave `prazo`) cai em
 * "Todos" (`null`), porque a API devolve a fila inteira e a aba não existe.
 */
export const abaDaUrl = (
	estado: EstadoDaAbaDosLeads | null,
	recorte: RecorteDosLeads | undefined,
): EstadoDaAbaDosLeads | null => (estado === ABA_VENCENDO && !recortaPorPrazo(recorte) ? null : estado)

/**
 * A triagem e a atribuição que a tela mostra escolhidas: as da URL que a leitura diz ter aplicado, e só
 * elas (review da #192). Sem o `recorte` (a API de antes, que ignora os dois), `null`: a tela não oferece os filtros.
 *
 * `doCaminhoAnterior`: a leitura à vista é a do caminho anterior (`manterAoTrocar`, a nova ainda lê). O que ela aplicou
 * não diz nada do pedido em voo, e o eco desfazia na hora a escolha no painel: enquanto a nova lê, vale o filtro da
 * URL. Quando a leitura do pedido chega, o eco volta a decidir (a API que recusou ou normalizou o valor).
 */
export function recorteNaTela(
	filtros: FiltrosDosLeads,
	recorte: RecorteDosLeads | undefined,
	doCaminhoAnterior = false,
): {
	triagem: TriagemNaFila | null
	atribuicao: AtribuicaoNaFila | null
	origem: OrigemNaFila | null
	credito: CreditoNaFila | null
	/** A API aplica a origem e o crédito (task 76): é ela que diz, com os dois campos no `recorte`. */
	comOrigemECredito: boolean
	/**
	 * A ordem que a leitura aplicou (task 95), a da lista à vista: a leitura velha, à vista enquanto a nova lê, diz
	 * a dela. Nula na ordem pelo prazo (a API sem ordem). O botão mostra a escolhida, da URL.
	 */
	ordem: OrdemNaFila | null
	/** A API ordena (task 95): ela diz, com o campo `ordem` no `recorte`. */
	comOrdem: boolean
} | null {
	if (!recorte) return null
	const triagem = filtros.triagem ?? null
	const atribuicao = filtros.atribuicao ?? null
	const origem = filtros.origem ?? null
	const credito = filtros.credito ?? null
	const vale = <T extends string>(pedido: T | null, aplicado: string | null | undefined): T | null =>
		pedido !== null && (doCaminhoAnterior || aplicado === pedido) ? pedido : null
	return {
		triagem: vale(triagem, recorte.triagem),
		atribuicao: vale(atribuicao, recorte.atribuicao),
		origem: vale(origem, recorte.origem),
		credito: vale(credito, recorte.credito),
		comOrigemECredito: recorte.origem !== undefined && recorte.credito !== undefined,
		ordem: umaDas(ORDENS_DA_FILA, recorte.ordem ?? null),
		comOrdem: recorte.ordem !== undefined,
	}
}

/**
 * Se a lista lida é a fila inteira: sem aba, corretor, busca, nem triagem ou atribuição aplicadas. Com
 * qualquer um, um lead some da lista sem sair da fila (review da #192). E sem o corte de linhas da API (50,
 * `LINHAS_DA_FILA`): as linhas lidas são todas as da fila (`naFila`, a contagem `TODOS`, que já aplica os
 * recortes). A fila maior que o corte some o lead que desceu além dele sem que saia da fila (segundo review).
 */
export function aListaEAFila(
	filtros: FiltrosDosLeads,
	recorte: RecorteDosLeads | undefined,
	lida: { linhas: number; naFila: number },
): boolean {
	return (
		!filtros.estado &&
		!filtros.corretor &&
		!filtros.busca.trim() &&
		!recorte?.triagem &&
		!recorte?.atribuicao &&
		!recorte?.origem &&
		!recorte?.credito &&
		lida.linhas === lida.naFila
	)
}

/**
 * A frase da fila vazia, pelo recorte que a esvaziou: a busca pesa mais, depois a triagem e a atribuição
 * (task 72), o corretor e a aba.
 */
export function vazioDaFila(filtros: FiltrosDosLeads): string {
	if (filtros.busca.trim()) return 'Nenhum lead com esse nome ou CPF.'
	if (filtros.triagem || filtros.atribuicao || filtros.origem || filtros.credito)
		return 'Nenhum lead com esses filtros.'
	if (filtros.corretor)
		return filtros.estado ? 'Nenhum lead deste corretor nesta situação.' : 'Nenhum lead deste corretor.'
	if (filtros.estado === ABA_VENCENDO) return 'Nenhum lead vencendo o prazo.'
	return filtros.estado ? 'Nenhum lead nesta situação.' : 'Nenhum lead na fila.'
}

/**
 * O corretor que já responde por todos os leads marcados, ou `null`. O envio em lote o tira das opções,
 * como o envio de um lead tira o responsável dele: escolhê-lo não enviaria nada.
 */
export function responsavelDeTodos(leads: readonly { corretorId?: string | null }[]): string | null {
	const primeiro = leads[0]?.corretorId ?? null
	if (!primeiro) return null
	return leads.every(lead => lead.corretorId === primeiro) ? primeiro : null
}
