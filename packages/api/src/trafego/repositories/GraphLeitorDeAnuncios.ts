import { GRAPH_API_VERSION } from '@atendimento/repositories/GraphInstagramMessenger'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import type { ApplicationErrors } from '@trafego/errors'
import { diaDe } from '@trafego/objects'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { LeitorDeAnuncios, type LeituraDaMeta } from './LeitorDeAnuncios'

/** A conta de anúncios `01 - DW IMOVEIS`. O id não é segredo. */
const CONTA = `https://graph.facebook.com/${GRAPH_API_VERSION}/act_1635450838219289`
const TIMEOUT_MS = 30_000
const POR_PAGINA = '500'
/**
 * Sem pedir pela situação, a Meta esconde o que foi arquivado: o gasto sumiria da conta, e o lead antigo perderia a
 * campanha. `DELETED` só vale no relatório de gasto; nas listas é erro 400.
 */
const DA_CAMPANHA = ['ACTIVE', 'PAUSED', 'IN_PROCESS', 'WITH_ISSUES', 'ARCHIVED']
const DO_ANUNCIO = [
	...DA_CAMPANHA,
	'CAMPAIGN_PAUSED',
	'ADSET_PAUSED',
	'PENDING_REVIEW',
	'DISAPPROVED',
	'PREAPPROVED',
	'PENDING_BILLING_INFO',
]

const Campanha = z.object({ id: z.string(), name: z.string(), effective_status: z.string() })
const Anuncio = z.object({
	id: z.string(),
	campaign_id: z.string(),
	effective_status: z.string(),
	/** Sem `end_time`, o conjunto não tem fim marcado. */
	adset: z.object({ end_time: z.string().optional() }).optional(),
	creative: z.object({ thumbnail_url: z.string().optional() }).optional(),
})
const Gasto = z.object({
	campaign_id: z.string(),
	campaign_name: z.string(),
	date_start: z.iso.date(),
	/** Reais, em texto: "19.99". */
	spend: z.string().regex(/^\d+(\.\d+)?$/),
})
const pagina = <T extends z.ZodType>(linha: T) =>
	z.object({
		data: z.array(linha),
		paging: z
			.object({ cursors: z.object({ after: z.string() }).optional(), next: z.string().optional() })
			.optional(),
	})

/** A mensagem da Meta e o token não entram no log; o `details` não é impresso, por isso a linha. */
const falha = (details: {
	motivo?: string
	nome?: string
	lista?: string
	status?: number
	codigo?: number
}): never => {
	console.error(`[trafego] falha na leitura da Meta: ${JSON.stringify(details)}`)
	throw new BaseError<ApplicationErrors>('FALHA_NA_LEITURA_DA_META', details)
}

/** A Marketing API, só com GET. O token é lido na hora: a API sobe sem ele. */
@injectable()
export class GraphLeitorDeAnuncios extends LeitorDeAnuncios {
	constructor(private readonly relogio: Relogio) {
		super()
	}

	async ler(desde: string): Promise<LeituraDaMeta> {
		const token = process.env.META_ADS_TOKEN
		if (!token) return falha({ motivo: 'META_ADS_TOKEN ausente' })
		const agora = this.relogio.agora()
		const [campanhas, anuncios, gastos] = await Promise.all([
			listar(token, 'campaigns', Campanha, {
				fields: 'id,name,effective_status',
				effective_status: JSON.stringify(DA_CAMPANHA),
			}),
			listar(token, 'ads', Anuncio, {
				fields:
					'id,campaign_id,effective_status,adset{end_time},creative.thumbnail_width(480).thumbnail_height(480){thumbnail_url}',
				effective_status: JSON.stringify(DO_ANUNCIO),
			}),
			listar(token, 'insights', Gasto, {
				fields: 'campaign_id,campaign_name,spend',
				level: 'campaign',
				time_increment: '1',
				time_range: JSON.stringify({ since: desde, until: diaDe(agora) }),
				filtering: JSON.stringify([
					{ field: 'campaign.effective_status', operator: 'IN', value: [...DA_CAMPANHA, 'DELETED'] },
				]),
			}),
		])
		// a Meta segue dizendo ACTIVE depois do fim do conjunto
		const rodando = (a: z.infer<typeof Anuncio>) =>
			a.effective_status === 'ACTIVE' && !(a.adset?.end_time && new Date(a.adset.end_time) <= agora)
		const comAnuncio = new Set(anuncios.filter(rodando).map(a => a.campaign_id))
		const imagens = new Map<string, string>()
		// os que estão rodando por último: a imagem deles é a que fica
		for (const a of anuncios.toSorted((x, y) => Number(rodando(x)) - Number(rodando(y))))
			if (a.creative?.thumbnail_url) imagens.set(a.campaign_id, a.creative.thumbnail_url)
		const catalogo = new Map(
			gastos.map(g => [g.campaign_id, { id: g.campaign_id, nome: g.campaign_name, noAr: false }]),
		)
		for (const c of campanhas)
			catalogo.set(c.id, {
				id: c.id,
				nome: c.name,
				noAr: c.effective_status === 'ACTIVE' && comAnuncio.has(c.id),
			})
		return {
			campanhas: [...catalogo.values()].map(c => ({ ...c, imagem: imagens.get(c.id) ?? null })),
			anuncios: anuncios.map(a => ({ id: a.id, campanhaId: a.campaign_id })),
			gastos: gastos.map(g => ({
				campanhaId: g.campaign_id,
				dia: g.date_start,
				centavos: Math.round(Number(g.spend) * 100),
			})),
		}
	}
}

/** Todas as páginas de uma lista da conta, ou lança. */
async function listar<T extends z.ZodType>(
	token: string,
	lista: string,
	linha: T,
	busca: Record<string, string>,
): Promise<z.infer<T>[]> {
	const linhas: z.infer<T>[] = []
	let after: string | undefined
	do {
		// pelo cursor, e não pelo `next`: aquele endereço traz o token
		const url = `${CONTA}/${lista}?${new URLSearchParams({ ...busca, limit: POR_PAGINA, ...(after && { after }) })}`
		const { data: lida, error } = await tryCatchAsync(async () => {
			const resposta = await fetch(url, {
				headers: { authorization: `Bearer ${token}` },
				signal: AbortSignal.timeout(TIMEOUT_MS),
			})
			return { ok: resposta.ok, status: resposta.status, corpo: (await resposta.json()) as unknown }
		})
		if (!lida) return falha({ motivo: 'rede', lista, nome: (error as Error | undefined)?.name })
		const { ok, status, corpo } = lida
		if (!ok) return falha({ lista, status, codigo: codigoDaMeta(corpo) })
		const { data: valida } = pagina(linha).safeParse(corpo)
		if (!valida) return falha({ motivo: 'resposta fora do formato', lista })
		linhas.push(...valida.data)
		after = valida.paging?.next ? valida.paging.cursors?.after : undefined
		if (valida.paging?.next && !after) return falha({ motivo: 'página seguinte sem cursor', lista })
	} while (after)
	return linhas
}

function codigoDaMeta(corpo: unknown): number | undefined {
	return z.object({ error: z.object({ code: z.number() }) }).safeParse(corpo).data?.error.code
}
