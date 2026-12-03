import { Calendar, List, Search, Shield, User } from 'lucide-react'
import type { ReactNode } from 'react'
import { comTodos, opcoesDePeriodo, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { Cabecalho } from '../Cabecalho'
import { type EventoAuditado, ListaDeEventos } from '../ListaDeEventos'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Painel } from '../Painel'
import { Seletor, SeletorDeBusca } from '../Seletor'
import { TelaHub } from '../TelaHub'

export type { EventoAuditado, TipoEventoAuditoria } from '../ListaDeEventos'

/** As janelas do seletor de período (`PERIODOS_DA_TRILHA`, na API); o pen abre na última semana. */
export const PERIODOS_DA_A12 = ['1', '7', '30', '90'] as const
export type PeriodoDaA12 = (typeof PERIODOS_DA_A12)[number]
const PERIODOS = opcoesDePeriodo(PERIODOS_DA_A12)

/** "Todos os eventos": as categorias de `CATEGORIAS_DA_TRILHA`, na API. */
export const CATEGORIAS_DA_A12 = {
	DOCUMENTOS: 'Documentos',
	FINANCIAMENTO: 'Financiamento',
	/** O pós-conformidade (task 68): prefeitura, nota, pagamento. */
	FINANCEIRO: 'Financeiro',
	NEGOCIACOES: 'Negociações',
	CLIENTES_E_LEADS: 'Clientes e leads',
	INTERESSES_E_VISITAS: 'Interesses e visitas',
	IMOVEIS: 'Imóveis',
	EQUIPE: 'Equipe e regras',
	TITULAR: 'Pedidos do titular',
} as const
export type CategoriaDaA12 = keyof typeof CATEGORIAS_DA_A12
const CATEGORIAS = comTodos(
	'Todos os eventos',
	(Object.keys(CATEGORIAS_DA_A12) as CategoriaDaA12[]).map(id => ({ id, rotulo: CATEGORIAS_DA_A12[id] })),
)

/** "Todos os perfis": os papéis de hoje. */
export const PERFIS_DA_A12 = {
	GERENTE: 'Gerente',
	CORRETOR: 'Corretor',
	CORRESPONDENTE: 'Correspondente',
	FINANCEIRO: 'Financeiro',
} as const
export type PerfilDaA12 = keyof typeof PERFIS_DA_A12
const PERFIS = comTodos(
	'Todos os perfis',
	(Object.keys(PERFIS_DA_A12) as PerfilDaA12[]).map(id => ({ id, rotulo: PERFIS_DA_A12[id] })),
)

/** Os filtros da barra (A12 · Filtros, VyoRs), todos na API e na URL (task 20). */
export interface FiltrosDaAuditoria {
	periodo: PeriodoDaA12
	categoria: CategoriaDaA12 | null
	/** O id da pessoa; as opções são quem agiu no período. */
	pessoa: string | null
	pessoas: readonly { id: string; rotulo: string }[]
	perfil: PerfilDaA12 | null
	/** "Cliente ou unidade": o texto que o campo mostra. */
	busca: string
}

export interface AuditoriaProps {
	/** Task 42: a paginação abaixo da lista (C · Paginação); só aparece com mais de uma página. */
	paginacao?: PaginacaoProps
	iniciais: string
	filtros: FiltrosDaAuditoria
	/** "1.284 eventos no período" */
	contagem: string
	eventos: EventoAuditado[]
	aoVerDetalhe?: (id: string) => void
	aoFiltrar?: (mudanca: {
		periodo?: PeriodoDaA12
		categoria?: CategoriaDaA12 | null
		pessoa?: string | null
		perfil?: PerfilDaA12 | null
	}) => void
	aoBuscar?: (texto: string) => void
	/** O painel do evento aberto (A12.1, task 28), por cima da lista. */
	detalhe?: ReactNode
}

/** A12 · Admin — auditoria (s8Vq40). */
export function Auditoria(props: AuditoriaProps) {
	const { filtros } = props
	const pessoas = comTodos('Todas as pessoas', filtros.pessoas)
	const filtrando = Boolean(filtros.categoria || filtros.pessoa || filtros.perfil || filtros.busca.trim())
	return (
		// O pen destaca "Visão geral" nesta tela — achado contra o pen, espelhado até o desenho decidir. O
		// "Ver detalhe" da navbar saiu com a task 28: ele não tinha evento escolhido; o detalhe é o da linha.
		<TelaHub navbar={{ ativa: 'visao-geral', iniciais: props.iniciais }}>
			<Cabecalho
				titulo="Auditoria"
				subtitulo="Registro imutável de quem fez o quê, quando e sobre qual cliente ou unidade"
			>
				<Seletor
					icone={Calendar}
					nome="Período"
					rotulo={rotuloDoFiltro(PERIODOS, filtros.periodo, 'Últimos 7 dias')}
					opcoes={PERIODOS}
					aoEscolher={id => props.aoFiltrar?.({ periodo: id as PeriodoDaA12 })}
				/>
			</Cabecalho>
			<div className="dwhub-filtros">
				<Seletor
					variante="chip"
					icone={List}
					nome="Filtrar por evento"
					rotulo={rotuloDoFiltro(CATEGORIAS, filtros.categoria, 'Todos os eventos')}
					// o estado ativo (125-A, D-5): o evento, a pessoa e o perfil têm "todos"; o período, não
					ativo={!!filtros.categoria}
					opcoes={CATEGORIAS}
					aoEscolher={id => props.aoFiltrar?.({ categoria: (id || null) as CategoriaDaA12 | null })}
				/>
				<Seletor
					variante="chip"
					icone={User}
					nome="Filtrar por pessoa"
					// a pessoa escolhida pode não ter agido no período novo: as opções são só quem agiu nele
					rotulo={rotuloDoFiltro(pessoas, filtros.pessoa, 'Todas as pessoas', 'Pessoa sem evento no período')}
					ativo={!!filtros.pessoa}
					opcoes={pessoas}
					aoEscolher={id => props.aoFiltrar?.({ pessoa: id || null })}
				/>
				<Seletor
					variante="chip"
					icone={Shield}
					nome="Filtrar por perfil"
					rotulo={rotuloDoFiltro(PERFIS, filtros.perfil, 'Todos os perfis')}
					ativo={!!filtros.perfil}
					opcoes={PERFIS}
					aoEscolher={id => props.aoFiltrar?.({ perfil: (id || null) as PerfilDaA12 | null })}
				/>
				<SeletorDeBusca
					variante="chip"
					icone={Search}
					rotulo="Cliente ou unidade"
					valor={filtros.busca}
					aoMudar={texto => props.aoBuscar?.(texto)}
				/>
				<div className="dwhub-navbar-espaco" />
				<span className="dwhub-filtros-contagem">{props.contagem}</span>
			</div>
			<Painel titulo="Eventos" subtitulo="Nenhum registro pode ser editado ou apagado">
				{props.eventos.length === 0 ? (
					<p className="dwhub-vazio">
						{filtrando ? 'Nenhum evento com esses filtros no período.' : 'Nenhum evento no período.'}
					</p>
				) : null}
				<ListaDeEventos eventos={props.eventos} aoVerDetalhe={id => props.aoVerDetalhe?.(id)} />
				{props.paginacao ? <Paginacao {...props.paginacao} /> : null}
			</Painel>
			{props.detalhe}
		</TelaHub>
	)
}
