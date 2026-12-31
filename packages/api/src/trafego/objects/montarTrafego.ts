/**
 * As contas da aba Tráfego (spec `2026-12-28-task-130-6-aba-trafego-design.md`, "Os números"). A campanha do lead é
 * calculada aqui, a cada leitura: o lead antigo se liga sozinho quando a Meta é lida.
 */
import {
	type CampanhaDaMeta,
	type CatalogoDaMeta,
	indexar,
	ligar,
	type OrigemGravada,
	sinalDeAnuncio,
} from './sinalDeAnuncio'

/** O id da linha dos leads de anúncio que não se ligam a campanha nenhuma. O nome dela quem escreve é o site. */
export const NAO_IDENTIFICADA = 'NAO_IDENTIFICADA'

export interface LeadLido extends OrigemGravada {
	id: string
	/** Nulo no lead da captura, que ainda não virou cliente. */
	clienteId: string | null
	chegouEm: Date
	/** Já fez uma visita depois de chegar. */
	visitou: boolean
	/** Já assinou depois de chegar, e o contrato vale. */
	assinou: boolean
}

/** Um mês, já recortado. */
export interface FatosDoTrafego {
	catalogo: CatalogoDaMeta
	/** A última leitura completa da Meta; nula antes da primeira. */
	lidaEm: Date | null
	gastos: { campanhaId: string; centavos: number }[]
	/** As conversas do Instagram que começaram por um anúncio. */
	contatosDaDuda: { anuncioId: string }[]
	/** Todos os leads do mês, por ordem de chegada: quem separa os de anúncio é esta conta. */
	leads: LeadLido[]
}

/** Dinheiro em centavos. */
export interface Numeros {
	/** Nulo quando não se sabe: sem leitura da Meta, ou na linha não identificada. */
	investido: number | null
	contatos: number
	leads: number
	visitas: number
	contratos: number
	/** Nulos sem gasto conhecido ou sem ninguém para dividir. */
	custoPorLead: number | null
	custoPorVisita: number | null
	custoPorContrato: number | null
}
export type LinhaDaCampanha = CampanhaDaMeta & Numeros

export interface TrafegoMontado {
	lidaEm: Date | null
	/** Quantas campanhas estão no ar. */
	noAr: number
	/** Sem filtro, os custos deixam de fora as campanhas de WhatsApp. O resto soma todas. */
	total: Numeros
	/** O gasto que os custos do total não contam, em centavos. */
	foraDoCusto: number
	campanhas: LinhaDaCampanha[]
	porDia: { dia: string; duda: number; pagina: number }[]
	/** As campanhas do filtro, sem ele aplicado. */
	opcoes: { id: string; nome: string }[]
}

type Contagem = Pick<Numeros, 'investido' | 'contatos' | 'leads' | 'visitas' | 'contratos'>

/**
 * Quem chega por campanha de WhatsApp não deixa sinal de anúncio no Hub: o gasto entraria no custo sem o lead (decisão do
 * Gabriel, 31/12).
 * shortcut: a marca é o `[WPP]` que a DW põe no nome; sem ela, ler o `destination_type` dos conjuntos na Meta.
 */
const ehDeWhatsapp = (nome: string) => /\[\s*(WPP|WHATSAPP)\s*\]/i.test(nome)

/** `medidas`: o que entra nos custos, quando não é tudo. */
function comCustos(c: Contagem, medidas: Contagem = c): Numeros {
	const { investido } = medidas
	const custo = (por: number) => (investido === null || por === 0 ? null : Math.round(investido / por))
	return {
		investido: c.investido,
		contatos: c.contatos,
		leads: c.leads,
		visitas: c.visitas,
		contratos: c.contratos,
		custoPorLead: custo(medidas.leads),
		custoPorVisita: custo(medidas.visitas),
		custoPorContrato: custo(medidas.contratos),
	}
}

const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' })
/** `AAAA-MM-DD`, em Fortaleza. */
export const diaDe = (instante: Date): string => DIA.format(instante)

/** `dias`: os do período, na ordem. `filtro`: o id de uma campanha, ou `NAO_IDENTIFICADA`. */
export function montarTrafego(fatos: FatosDoTrafego, dias: string[], filtro?: string): TrafegoMontado {
	const { catalogo, lidaEm } = fatos
	const indice = indexar(catalogo)
	const linhas = new Map<string, CampanhaDaMeta & Contagem>()
	const linha = (campanhaId: string | null) => {
		const campanha = campanhaId ? indice.campanhas.get(campanhaId) : undefined
		const id = campanha?.id ?? NAO_IDENTIFICADA
		const achada = linhas.get(id)
		if (achada) return achada
		const nova = {
			id,
			nome: campanha?.nome ?? '',
			noAr: campanha?.noAr ?? false,
			imagem: campanha?.imagem ?? null,
			investido: campanha ? 0 : null,
			contatos: 0,
			leads: 0,
			visitas: 0,
			contratos: 0,
		}
		linhas.set(id, nova)
		return nova
	}

	for (const { id, noAr } of catalogo.campanhas) if (noAr) linha(id)
	for (const { campanhaId, centavos } of fatos.gastos) {
		const l = linha(campanhaId)
		l.investido = (l.investido ?? 0) + centavos
	}
	for (const { anuncioId } of fatos.contatosDaDuda) linha(indice.anuncios.get(anuncioId) ?? null).contatos++

	// a mesma pessoa pode ter duas fichas (fusão de clientes): a visita e o contrato são dela, na primeira
	const contadas = new Set<string>()
	const porDia = new Map(dias.map(dia => [dia, { dia, duda: 0, pagina: 0 }]))
	for (const lead of fatos.leads) {
		const sinal = sinalDeAnuncio(lead)
		if (!sinal) continue
		const l = linha(ligar(sinal, indice))
		l.leads++
		if (sinal.porta === 'PAGINA') l.contatos++
		if (!lead.clienteId || !contadas.has(lead.clienteId)) {
			if (lead.visitou) l.visitas++
			if (lead.assinou) l.contratos++
		}
		if (lead.clienteId) contadas.add(lead.clienteId)
		const dia = porDia.get(diaDe(lead.chegouEm))
		if (dia && (!filtro || filtro === l.id)) dia[sinal.porta === 'DUDA' ? 'duda' : 'pagina']++
	}

	const todas = [...linhas.values()].sort(
		(a, b) =>
			Number(a.id === NAO_IDENTIFICADA) - Number(b.id === NAO_IDENTIFICADA) ||
			(b.investido ?? 0) - (a.investido ?? 0) ||
			a.nome.localeCompare(b.nome, 'pt-BR') ||
			a.id.localeCompare(b.id),
	)
	const campanhas = filtro ? todas.filter(c => c.id === filtro) : todas
	const somar = (de: Contagem[]): Contagem => {
		const soma = (chave: keyof Contagem) => de.reduce((n, c) => n + (c[chave] ?? 0), 0)
		return {
			investido: lidaEm === null || filtro === NAO_IDENTIFICADA ? null : soma('investido'),
			contatos: soma('contatos'),
			leads: soma('leads'),
			visitas: soma('visitas'),
			contratos: soma('contratos'),
		}
	}
	const tudo = somar(campanhas)
	const medidas = filtro ? tudo : somar(campanhas.filter(c => !ehDeWhatsapp(c.nome)))
	return {
		lidaEm,
		noAr: campanhas.filter(c => c.noAr).length,
		total: comCustos(tudo, medidas),
		foraDoCusto: (tudo.investido ?? 0) - (medidas.investido ?? 0),
		campanhas: campanhas.map(({ id, nome, noAr, imagem, ...contagem }) => ({
			id,
			nome,
			noAr,
			imagem,
			...comCustos(contagem),
		})),
		porDia: [...porDia.values()],
		opcoes: todas.map(({ id, nome }) => ({ id, nome })),
	}
}
