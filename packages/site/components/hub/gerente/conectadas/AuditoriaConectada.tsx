'use client'

import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro, lerId, opcoesDaLeitura } from '@/lib/hub/filtrosNaUrl'
import { dataHora, hora } from '@/lib/hub/formatar'
import { papelDoFiltroNaApi } from '@/lib/hub/gerente'
import {
	alvoDoEvento,
	autorDoEvento,
	destinoDoEvento,
	leituraDaAcao,
	paresDoEvento,
} from '@/lib/hub/leituraDaAuditoria'
import { lerPagina, type PaginaDaLista } from '@/lib/hub/paginacao'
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
import { DetalheDoEvento } from '../DetalheDoEvento'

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
	const navbar = { ativa: undefined, iniciais }
	/** O evento do painel (A12.1, task 28); a escolha some se a página ou o filtro o tirou da lista. */
	const [aberto, setAberto] = useState<string | null>(null)
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A12}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { total, eventos, autores } = leitura.dados
	const evento = aberto ? eventos.find(e => e.id === aberto) : undefined
	/**
	 * A página ou o filtro tirou o evento da lista: a escolha some junto (review da #257). Guardada, ela
	 * reabria o painel sozinho ao voltar a uma lista com o evento, tomando o foco sem ninguém pedir. Ajuste
	 * de estado no render, sem efeito: o React refaz este render antes de pintar.
	 */
	if (aberto && !evento) setAberto(null)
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
			aoVerDetalhe={setAberto}
			detalhe={
				<AnimatePresence>
					{evento ? (
						<DetalheDoEvento
							key={evento.id}
							{...leituraDaAcao(evento.acao, evento.dados)}
							quando={dataHora(evento.em)}
							autor={autorDoEvento(evento)}
							cliente={evento.cliente}
							alvo={alvoDoEvento(evento)}
							destino={destinoDoEvento(evento)}
							pares={paresDoEvento(evento)}
							aoFechar={() => setAberto(null)}
						/>
					) : null}
				</AnimatePresence>
			}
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
