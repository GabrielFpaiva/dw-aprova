export interface CampanhaDaMeta {
	id: string
	nome: string
	/** Ativa na Meta e com anúncio rodando: a Meta a mantém ativa depois que os conjuntos acabam. */
	noAr: boolean
	imagem: string | null
}

/** O que a Meta informou e o banco guarda. */
export interface CatalogoDaMeta {
	campanhas: CampanhaDaMeta[]
	anuncios: { id: string; campanhaId: string }[]
}

export interface IndiceDaMeta {
	campanhas: Map<string, CampanhaDaMeta>
	/** Do anúncio para a campanha dele. */
	anuncios: Map<string, string>
}

export const indexar = ({ campanhas, anuncios }: CatalogoDaMeta): IndiceDaMeta => ({
	campanhas: new Map(campanhas.map(c => [c.id, c])),
	anuncios: new Map(anuncios.map(a => [a.id, a.campanhaId])),
})

/** O que o lead guarda de onde veio. */
export interface OrigemGravada {
	anuncio: string | null
	campanha: string | null
	link: string | null
}

export interface SinalDeAnuncio {
	porta: 'DUDA' | 'PAGINA'
	anuncioId: string | null
	campanhaId: string | null
}

const ID = /^\d{6,}$/
/** `EntregarLead` grava `id · título`, ou só o id. */
const ID_DA_DUDA = /^(\d{6,})(?:\s*·|\s*$)/

const idOuNulo = (texto: string | null) => (texto && ID.test(texto) ? texto : null)

function pago(link: string): boolean {
	return URL.canParse(link) && new URL(link).searchParams.get('utm_medium') === 'paid_social'
}

/** O lead veio de anúncio? Só a página grava `link`; o link da bio e o do corretor, com UTM em palavras, não são. */
export function sinalDeAnuncio({ anuncio, campanha, link }: OrigemGravada): SinalDeAnuncio | null {
	if (link === null) {
		const anuncioId = anuncio?.match(ID_DA_DUDA)?.[1]
		return anuncioId ? { porta: 'DUDA', anuncioId, campanhaId: null } : null
	}
	const anuncioId = idOuNulo(anuncio)
	const campanhaId = idOuNulo(campanha)
	return anuncioId || campanhaId || pago(link) ? { porta: 'PAGINA', anuncioId, campanhaId } : null
}

/** O id da campanha, pelo anúncio e, sem ele, pela própria campanha. Nulo: "Campanha não identificada". */
export function ligar({ anuncioId, campanhaId }: SinalDeAnuncio, indice: IndiceDaMeta): string | null {
	const doAnuncio = anuncioId && indice.anuncios.get(anuncioId)
	if (doAnuncio) return doAnuncio
	return campanhaId && indice.campanhas.has(campanhaId) ? campanhaId : null
}

/** O nome, na Meta, da campanha de onde o lead veio. */
export function nomeDaCampanha(origem: OrigemGravada, indice: IndiceDaMeta): string | null {
	const sinal = sinalDeAnuncio(origem)
	const id = sinal && ligar(sinal, indice)
	return (id && indice.campanhas.get(id)?.nome) || null
}
