import { IMOVEIS, type Imovel } from './conteudo'
import { fotoLiberada, IMAGENS_LIBERADAS, type ImagemLiberada } from './imagensLiberadas'

/**
 * Os empreendimentos da home a partir do catálogo publicado (task 74, decisão 16 da supertask de 29/09).
 *
 * A landing não tem conta nem token de cliente, então lê a vitrine anônima da API
 * (`GET /vitrine/empreendimentos`), que devolve só o empreendimento publicado e só as fotos do bucket
 * público `empreendimentos`. Quando a vitrine não tem o que mostrar, ou a API falha, demora ou
 * responde fora do formato, a home cai no conteúdo fixo (`IMOVEIS`): a landing nunca quebra por
 * causa da API.
 */

/** Quanto a home espera a API antes de desistir e mostrar o conteúdo fixo. */
const ESPERA_DA_API_MS = 2500

/** De quanto em quanto tempo a home relê a vitrine (ISR). */
export const RELEITURA_DA_VITRINE_S = 300

type Faixa = { de: number; ate: number } | null

const numero = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

function faixa(f: Faixa, singular: string, plural: string): string | null {
	if (!f) return null
	const unidade = f.ate === 1 ? singular : plural
	return f.de === f.ate ? `${numero(f.de)} ${unidade}` : `${numero(f.de)} a ${numero(f.ate)} ${unidade}`
}

const ehFaixa = (v: unknown): v is Faixa =>
	v === null ||
	(typeof v === 'object' &&
		typeof (v as { de?: unknown }).de === 'number' &&
		typeof (v as { ate?: unknown }).ate === 'number')

/**
 * A URL da foto, só se for http(s) absoluta; normalizada pelo `URL`, que codifica aspas e espaço —
 * ela entra num `url("…")` de CSS.
 */
function fotoValida(valor: unknown): string | null {
	if (typeof valor !== 'string') return null
	try {
		const url = new URL(valor)
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
	} catch {
		return null
	}
}

/**
 * A foto passa pelo otimizador do Next (`/_next/image`) se for do próprio site (caminho local) ou do
 * bucket público do projeto Supabase do build (`lib/imagensLiberadas.ts`, a mesma constante do
 * `remotePatterns`). Qualquer outra sai crua: o otimizador recusaria o host.
 */
export function fotoOtimizavel(
	url: string,
	liberadas: readonly ImagemLiberada[] = IMAGENS_LIBERADAS,
): boolean {
	if (url.startsWith('/') && !url.startsWith('//')) return true
	return fotoLiberada(url, liberadas)
}

function imovelDaVitrine(e: unknown): Imovel | null {
	if (typeof e !== 'object' || e === null) return null
	const { id, nome, bairro, cidade, fotos, quartos, metragem } = e as Record<string, unknown>
	if (typeof id !== 'string' || typeof nome !== 'string' || typeof bairro !== 'string') return null
	if (typeof cidade !== 'string' || !Array.isArray(fotos) || !ehFaixa(quartos) || !ehFaixa(metragem))
		return null
	// A capa é a primeira foto que é URL de verdade; sem foto, o card não entra na faixa de fotos.
	const foto = fotos.map(fotoValida).find(f => f !== null)
	if (!foto) return null
	const detalhe = [faixa(quartos, 'quarto', 'quartos'), faixa(metragem, 'm²', 'm²')].filter(Boolean)
	return {
		id,
		nome,
		bairro: [bairro.trim(), cidade.trim()].filter(Boolean).join(', '),
		detalhe: quartos ? detalhe.join(', ') : null,
		situacao: null,
		parcela: null,
		selos: [],
		foto,
	}
}

/** Os cards da resposta da vitrine; o que estiver fora do formato fica de fora, sem lançar. */
export function imoveisDaVitrine(corpo: unknown): Imovel[] {
	if (typeof corpo !== 'object' || corpo === null) return []
	const { empreendimentos } = corpo as { empreendimentos?: unknown }
	if (!Array.isArray(empreendimentos)) return []
	return empreendimentos.map(imovelDaVitrine).filter((i): i is Imovel => i !== null)
}

/**
 * Os cards da home: a vitrine da API, ou o conteúdo fixo se ela não tiver nenhum card com foto ou
 * falhar. Roda no servidor do Next, com a resposta guardada por `RELEITURA_DA_VITRINE_S`.
 */
export async function buscarImoveis(
	fetcher: typeof fetch = fetch,
	api: string | undefined = process.env.NEXT_PUBLIC_API_URL,
): Promise<Imovel[]> {
	if (!api) return IMOVEIS
	try {
		const resposta = await fetcher(`${api.replace(/\/+$/, '')}/vitrine/empreendimentos`, {
			signal: AbortSignal.timeout(ESPERA_DA_API_MS),
			next: { revalidate: RELEITURA_DA_VITRINE_S },
		} as RequestInit)
		if (!resposta.ok) return IMOVEIS
		const imoveis = imoveisDaVitrine(await resposta.json())
		return imoveis.length ? imoveis : IMOVEIS
	} catch {
		return IMOVEIS
	}
}
