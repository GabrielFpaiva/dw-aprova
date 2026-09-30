import { CAMINHOS_DO_GERENTE } from './gerente'
/**
 * A fila de leads do Gerente (A02, task 53): o que a tela deriva da leitura e da URL. A aba, o corretor e
 * a busca moram na URL (`/dwhub/leads?estado=NOVO&corretor=…&busca=Ana`), como a task 20 faz nas outras
 * listas: recarregar, voltar e mandar o link mantêm o recorte. E vão à API como parâmetro.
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

export interface FiltrosDosLeads {
	estado: EstadoNaFilaDoGerente | null
	/** O id do corretor dono da carteira; null é todos. */
	corretor: string | null
	busca: string
}

/** O que a tela lê da URL: `URLSearchParams` ou o `ReadonlyURLSearchParams` do Next. */
interface ConsultaDaUrl {
	get(chave: string): string | null
}

/**
 * A regra do `z.uuid()` da API (versão 1–8, variante 8–b, e o nulo e o máximo): um id fora dela iria
 * à API, que recusa (400), e a tela ficaria no erro em vez de na fila sem filtro. `leadsDoGerente.test.ts`
 * compara com a regex do zod instalado na API.
 */
const UUID =
	/^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/
/** O que a API aceita na busca (`busca: z.string().trim().max(100)`); mais que isso ela recusa. */
const MAXIMO_DA_BUSCA = 100

/** Estado fora da fila e corretor que não é uuid ficam de fora: a API recusaria (400). */
export function lerFiltrosDosLeads(consulta: ConsultaDaUrl): FiltrosDosLeads {
	const estado = consulta.get('estado')
	const corretor = consulta.get('corretor')
	return {
		estado: (ESTADOS_DA_FILA_DO_GERENTE as readonly string[]).includes(estado ?? '')
			? (estado as EstadoNaFilaDoGerente)
			: null,
		corretor: corretor && UUID.test(corretor) ? corretor : null,
		busca: consulta.get('busca')?.trim() ?? '',
	}
}

function comFiltros(base: string, filtros: FiltrosDosLeads): string {
	const consulta = new URLSearchParams()
	if (filtros.estado) consulta.set('estado', filtros.estado)
	if (filtros.corretor) consulta.set('corretor', filtros.corretor)
	const busca = filtros.busca.trim().slice(0, MAXIMO_DA_BUSCA)
	if (busca) consulta.set('busca', busca)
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
	comFiltros(CAMINHOS_DO_GERENTE.leads, filtros)

/** A URL da tela com o recorte escolhido. */
export const rotaDosLeads = (filtros: FiltrosDosLeads) => comFiltros('/dwhub/leads', filtros)

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export interface IndicadoresDosLeads {
	naFila: number
	novosNaSemana: number
	contatoPendente: number
	vencendoOPrazo: number
	recuperadosNoMes: number
	recuperadosSobreContatados: number
}

/** A segunda linha de cada indicador, como no pen (lQNyh): "8 novos esta semana". */
export function detalhesDosIndicadores(i: IndicadoresDosLeads) {
	return {
		naFila: `${plural(i.novosNaSemana, 'novo', 'novos')} esta semana`,
		contatoPendente: `${i.vencendoOPrazo} vencendo o prazo`,
		recuperadosNoMes: `${i.recuperadosSobreContatados}% dos contatados`,
	}
}

/** O subtítulo do painel diz a ordem e o prazo que a G05 tem agora. */
export const subtituloDaFila = (prazoDias: number) =>
	`Vencendo o prazo de ${plural(prazoDias, 'dia', 'dias')} primeiro, depois o mais antigo`

/** A frase da fila vazia, pelo recorte que a esvaziou: a busca pesa mais, depois o corretor e a aba. */
export function vazioDaFila(filtros: FiltrosDosLeads): string {
	if (filtros.busca.trim()) return 'Nenhum lead com esse nome ou CPF.'
	if (filtros.corretor)
		return filtros.estado ? 'Nenhum lead deste corretor nesta situação.' : 'Nenhum lead deste corretor.'
	return filtros.estado ? 'Nenhum lead nesta situação.' : 'Nenhum lead na fila.'
}
