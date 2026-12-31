import { mesDoInstante, rotuloDoMes } from './desempenho'
import { caminhoComFiltros } from './filtrosNaUrl'
import { diaMes, dinheiro, hora } from './formatar'

/** A aba Tráfego da Gerente (task 130.6): o que a tela deriva de `GET /hub/gerente/trafego` e da URL. */

interface Numeros {
	/** Centavos. Nulo quando não se sabe. */
	investido: number | null
	contatos: number
	leads: number
	visitas: number
	contratos: number
	custoPorLead: number | null
	custoPorVisita: number | null
	custoPorContrato: number | null
}

/** `TrafegoDoGerenteOutputSchema`, na API. */
export interface TrafegoLido {
	agora: string
	mes: string
	lidaEm: string | null
	noAr: number
	total: Numeros
	/** Centavos das campanhas de WhatsApp, fora dos custos do total. A API anterior não manda. */
	foraDoCusto?: number
	campanhas: (Numeros & { id: string; nome: string; noAr: boolean; imagem: string | null })[]
	porDia: { dia: string; duda: number; pagina: number }[]
	opcoes: { id: string; nome: string }[]
}

export const NAO_IDENTIFICADA = 'NAO_IDENTIFICADA'
const SEM_NOME = 'Campanha não identificada'

/** O nome como a Gerente o lê: sem os colchetes do começo e sem a data do fim. O da Meta fica no `title`. */
export function nomeDaCampanha(nome: string): string {
	const limpo = nome
		.replace(/^(\s*\[[^\]]*\])+\s*/, '')
		.replace(/\s*[-–—]\s*\d{1,2}\/\d{1,2}(\/\d{2,4})?\s*$/, '')
		.trim()
	return limpo || nome
}

const reais = (centavos: number) => dinheiro(String(centavos / 100))

/** Sem gasto conhecido, um traço; sem ninguém para dividir, a frase. Nunca um zero que pareça custo. */
export function custoNaTela(investido: number | null, custo: number | null, semNinguem: string): string {
	if (investido === null) return '—'
	return custo === null ? semNinguem : reais(custo)
}

const VELHO_MS = 3 * 60 * 60 * 1000

/** De quando são os números da Meta. A leitura é de hora em hora: com mais de três, algo parou. */
export function situacaoDaMeta(lidaEm: string | null, agora: Date): { texto: string; velho: boolean } {
	if (lidaEm === null)
		return {
			texto:
				'Ainda sem os dados da Meta. O gasto e o nome das campanhas aparecem depois da primeira leitura.',
			velho: true,
		}
	const em = new Date(lidaEm)
	return {
		texto: `Dados da Meta de ${diaMes(em)}, às ${hora(em)}.`,
		velho: agora.getTime() - em.getTime() > VELHO_MS,
	}
}

const nomeDoMes = (mes: string) => rotuloDoMes(mes).split(' ')[0] ?? mes

/** "1 a 28 de dezembro" no mês corrente; "novembro de 2026" no que passou. */
export function rotuloDoPeriodo(mes: string, agora: Date): string {
	if (mes !== mesDoInstante(agora)) return rotuloDoMes(mes)
	const hoje = Number(diaMes(agora).slice(0, 2))
	return `${hoje === 1 ? '1' : `1 a ${hoje}`} de ${nomeDoMes(mes)}`
}

export interface FiltrosDoTrafego {
	mes: string | null
	campanha: string | null
}

export function lerFiltrosDoTrafego(
	consulta: { get(chave: string): string | null },
	agora: Date,
): FiltrosDoTrafego {
	const mes = consulta.get('mes')
	const campanha = consulta.get('campanha')
	return {
		mes: mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) && mes <= mesDoInstante(agora) ? mes : null,
		campanha: campanha && (campanha === NAO_IDENTIFICADA || /^\d{1,32}$/.test(campanha)) ? campanha : null,
	}
}

export function caminhoDoTrafego({ mes, campanha }: FiltrosDoTrafego): string {
	return caminhoComFiltros('/hub/gerente/trafego', { mes, campanha })
}

export function opcoesDeCampanha(opcoes: TrafegoLido['opcoes']): { id: string; rotulo: string }[] {
	return opcoes.map(({ id, nome }) => ({
		id,
		rotulo: id === NAO_IDENTIFICADA ? SEM_NOME : nomeDaCampanha(nome),
	}))
}

/** As marcas do eixo: inteiras, redondas, até quatro degraus, cobrindo o maior dia. */
export function eixo(maximo: number): number[] {
	const teto = Math.max(maximo, 1)
	let passo = 1
	for (let dezena = 1; teto / passo > 4; dezena *= 10)
		for (const base of [1, 2, 5]) {
			passo = base * dezena
			if (teto / passo <= 4) break
		}
	return Array.from({ length: Math.ceil(teto / passo) + 1 }, (_, i) => i * passo)
}

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export interface CampanhaNaTela {
	id: string
	nome: string
	/** O nome na Meta, para achar no Gerenciador. */
	nomeInteiro: string
	imagem: string | null
	investido: string
	contatos: number
	leads: number
	custoPorLead: string
	visitas: number
	contratos: number
	custoPorContrato: string
}

export interface TrafegoNaTela {
	meta: { texto: string; velho: boolean }
	numeros: { rotulo: string; valor: string; detalhe: string }[]
	campanhas: CampanhaNaTela[]
	dias: { duda: number; pagina: number; barras: { rotulo: string; duda: number; pagina: number }[] }
	funil: { rotulo: string; n: number }[]
	nota: string
}

export function trafegoNaTela({ total, ...lido }: TrafegoLido, agora: Date): TrafegoNaTela {
	return {
		meta: situacaoDaMeta(lido.lidaEm, agora),
		numeros: [
			{
				rotulo: 'Investido',
				valor: total.investido === null ? '—' : reais(total.investido),
				detalhe:
					lido.lidaEm === null
						? 'sem os dados da Meta'
						: contar(lido.noAr, 'campanha no ar', 'campanhas no ar'),
			},
			{
				rotulo: 'Custo por lead',
				valor: custoNaTela(total.investido, total.custoPorLead, 'sem lead'),
				detalhe: contar(total.leads, 'lead de anúncio', 'leads de anúncio'),
			},
			{
				rotulo: 'Custo por visita',
				valor: custoNaTela(total.investido, total.custoPorVisita, 'sem visita'),
				detalhe: contar(total.visitas, 'visita', 'visitas'),
			},
			{
				rotulo: 'Custo por contrato',
				valor: custoNaTela(total.investido, total.custoPorContrato, 'sem contrato'),
				detalhe: contar(total.contratos, 'contrato', 'contratos'),
			},
		],
		campanhas: lido.campanhas.map(c => ({
			id: c.id,
			nome: c.id === NAO_IDENTIFICADA ? SEM_NOME : nomeDaCampanha(c.nome),
			nomeInteiro: c.nome || SEM_NOME,
			imagem: c.imagem,
			investido: c.investido === null ? '—' : reais(c.investido),
			contatos: c.contatos,
			leads: c.leads,
			custoPorLead: custoNaTela(c.investido, c.custoPorLead, 'sem lead'),
			visitas: c.visitas,
			contratos: c.contratos,
			custoPorContrato: custoNaTela(c.investido, c.custoPorContrato, 'sem contrato'),
		})),
		dias: {
			duda: lido.porDia.reduce((n, d) => n + d.duda, 0),
			pagina: lido.porDia.reduce((n, d) => n + d.pagina, 0),
			barras: lido.porDia.map(({ dia, duda, pagina }) => {
				const [, mes, d] = dia.split('-')
				return { rotulo: `${Number(d)}/${mes}`, duda, pagina }
			}),
		},
		funil: [
			{ rotulo: 'Contatos', n: total.contatos },
			{ rotulo: 'Leads', n: total.leads },
			{ rotulo: 'Visitas', n: total.visitas },
			{ rotulo: 'Contratos', n: total.contratos },
		],
		nota: `Visitas e contratos de quem chegou em ${nomeDoMes(lido.mes)}, contados até hoje.${
			lido.foraDoCusto
				? ` Os custos do alto não contam ${reais(lido.foraDoCusto)} de campanhas de WhatsApp: quem chega por elas não fica ligado ao anúncio.`
				: ''
		}`,
	}
}
