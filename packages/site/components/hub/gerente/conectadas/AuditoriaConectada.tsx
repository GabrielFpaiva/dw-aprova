'use client'

import { ScanSearch } from 'lucide-react'
import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro, lerId, opcoesDaLeitura } from '@/lib/hub/filtrosNaUrl'
import { hora } from '@/lib/hub/formatar'
import { papelDoFiltroNaApi } from '@/lib/hub/gerente'
import { alvoDoEvento, autorDoEvento, leituraDaAcao } from '@/lib/hub/leituraDaAuditoria'
import { lerPagina, type PaginaDaLista } from '@/lib/hub/paginacao'
import { pendente } from '@/lib/hub/pendencias'
import { useBuscaNaUrl, useFiltrosNaUrl, usePaginaNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { EstadoDaTela } from '../../EstadoDaTela'
import {
	Auditoria,
	CATEGORIAS_DA_A12,
	type CategoriaDaA12,
	PERFIS_DA_A12,
	PERIODOS_DA_A12,
	type PerfilDaA12,
} from '../Auditoria'

/** O que `GET /hub/admin/auditoria` devolve (TrilhaDeAuditoriaOutputSchema, na API). */
interface TrilhaLida {
	total: number
	/** Task 42; a API de antes não manda, e a lista não avisa o corte. */
	pagina?: PaginaDaLista
	/** Opcional só enquanto a API de antes do deploy não manda (`opcoesDaLeitura`). */
	autores?: { id: string; nome: string }[]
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

const CATEGORIAS = Object.keys(CATEGORIAS_DA_A12) as CategoriaDaA12[]
const PERFIS = Object.keys(PERFIS_DA_A12) as PerfilDaA12[]

/**
 * A12 ligada à API. Os cinco filtros da barra moram na URL (`?periodo=&categoria=&pessoa=&perfil=&busca=`,
 * task 20) e vão todos à API: a lista chega com 50 eventos. Sem período, a última semana, que a API
 * assume — e o caminho da leitura fica sem parâmetro.
 */
export function AuditoriaConectada({ iniciais }: { iniciais: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const periodo = lerFiltro(consulta, 'periodo', PERIODOS_DA_A12) ?? '7'
	const categoria = lerFiltro(consulta, 'categoria', CATEGORIAS)
	const pessoa = lerId(consulta, 'pessoa')
	const perfil = lerFiltro(consulta, 'perfil', PERFIS)
	const busca = useBuscaNaUrl(consulta, trocar)
	// task 42: a página também mora na URL
	const pagina = lerPagina(consulta)
	const leitura = useLeitura<TrilhaLida>(
		caminhoComFiltros('/hub/admin/auditoria', {
			dias: periodo === '7' ? null : periodo,
			categoria,
			autorId: pessoa,
			papel: papelDoFiltroNaApi(perfil),
			busca: busca.aplicada,
			pagina: pagina === 1 ? null : String(pagina),
		}),
		{ manterAoTrocar: true },
	)
	const lida = leitura.estado === 'pronta' ? leitura.dados : undefined
	const paginas = usePaginaNaUrl(consulta, trocar, lida?.pagina, lida?.eventos.length ?? 0, leitura.relendo)
	const navbar = { ativa: undefined, iniciais, acao: { rotulo: 'Ver detalhe', icone: ScanSearch } }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A12}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { total, eventos, autores } = leitura.dados
	return (
		<Auditoria
			paginacao={{ pagina: leitura.dados.pagina, unidade: 'eventos', aoIrPara: paginas.aoIrPara }}
			iniciais={iniciais}
			filtros={{
				periodo,
				categoria,
				pessoa,
				pessoas: opcoesDaLeitura(autores),
				perfil,
				busca: busca.texto,
			}}
			aoFiltrar={mudanca =>
				trocar({
					periodo:
						mudanca.periodo === undefined ? undefined : mudanca.periodo === '7' ? null : mudanca.periodo,
					categoria: mudanca.categoria,
					pessoa: mudanca.pessoa,
					perfil: mudanca.perfil,
				})
			}
			aoBuscar={busca.aoMudar}
			contagem={`${total} ${total === 1 ? 'evento' : 'eventos'} no período`}
			aoVerDetalhe={pendente('detalhe-do-evento-de-auditoria')}
			eventos={eventos.map(e => ({
				id: e.id,
				hora: hora(e.em),
				...leituraDaAcao(e.acao, e.dados),
				alvo: alvoDoEvento(e),
				autor: autorDoEvento(e),
			}))}
		/>
	)
}
