'use client'

import { ScanSearch } from 'lucide-react'
import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { hora } from '@/lib/hub/formatar'
import { alvoDoEvento, autorDoEvento, leituraDaAcao } from '@/lib/hub/leituraDaAuditoria'
import { pendente } from '@/lib/hub/pendencias'
import { EstadoDaTela } from '../../EstadoDaTela'
import { Auditoria } from '../Auditoria'

/** O que `GET /hub/admin/auditoria` devolve (TrilhaDeAuditoriaOutputSchema, na API). */
interface TrilhaLida {
	total: number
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
 * A leitura não manda `de`/`ate`, e a API corta nos últimos 7 dias (`TrilhaDeAuditoria`, `SEMANA_MS`).
 * Mudou lá? Muda aqui.
 */
const PERIODO = 'Últimos 7 dias'

/** A12 ligada à API. Os filtros do pen ainda não têm estado: a leitura abre na última semana. */
export function AuditoriaConectada({ iniciais }: { iniciais: string }) {
	const leitura = useLeitura<TrilhaLida>('/hub/admin/auditoria')
	const navbar = { ativa: undefined, iniciais, acao: { rotulo: 'Ver detalhe', icone: ScanSearch } }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A12}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { total, eventos } = leitura.dados
	return (
		<Auditoria
			iniciais={iniciais}
			periodo={PERIODO}
			contagem={`${total} ${total === 1 ? 'evento' : 'eventos'} no período`}
			aoVerDetalhe={pendente('detalhe-do-evento-de-auditoria')}
			eventos={eventos.map(e => ({
				id: e.id,
				hora: hora(e.em),
				...leituraDaAcao(e.acao),
				alvo: alvoDoEvento(e),
				autor: autorDoEvento(e),
			}))}
		/>
	)
}
