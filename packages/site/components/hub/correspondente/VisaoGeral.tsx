import { Building2, Calculator, Clock3, TriangleAlert, UserRoundX } from 'lucide-react'
import Link from 'next/link'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { AREAS_DO_CORRESPONDENTE } from '../Navbar'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { ACAO_NA_FILA, type AcaoNaFila, SITUACAO_NA_FILA, type SituacaoNaFila } from './situacoes'

export interface ProcessoNaFilaDoCorrespondente {
	id: string
	cliente: string
	unidade: string
	/** null enquanto a Caixa não deu protocolo: vira travessão. */
	protocolo: string | null
	/** "2 d", "6 h", "hoje" */
	paradoHa: string
	situacao: SituacaoNaFila
	acao: AcaoNaFila
	/** Para onde a ação leva. */
	href?: string
	/** A C02 do processo: a linha e o nome do cliente abrem ela. */
	processoHref?: string
}

export interface VisaoGeralCorrespondenteProps {
	iniciais: string
	/** "Bom dia, Rodrigo" */
	saudacao: string
	/** As opções do seletor "Todos os empreendimentos" (task 20): os dos processos abertos dele. */
	empreendimentos?: readonly { id: string; rotulo: string }[]
	/** O empreendimento escolhido; null é todos. */
	empreendimentoId?: string | null
	aoFiltrarEmpreendimento?: (id: string | null) => void
	total: number
	esperamVoce: { valor: number; detalhe: string }
	emAnalise: { valor: number; detalhe: string }
	pendencias: { valor: number; detalhe: string }
	processos: ProcessoNaFilaDoCorrespondente[]
	/** O correspondente só alcança Visão geral, Clientes e Financiamentos. */
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	/** O verde da navbar: abre o diálogo que escolhe o processo e leva à C04 (`useNovaSimulacao`). */
	aoNovaSimulacao: () => void
}

/** C01 · Correspondente — visão geral (P4p8F). */
export function VisaoGeral(props: VisaoGeralCorrespondenteProps) {
	const empreendimentos = comTodos('Todos os empreendimentos', props.empreendimentos ?? [])
	return (
		<TelaHub
			navbar={{
				ativa: 'visao-geral',
				areas: AREAS_DO_CORRESPONDENTE,
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				perfilRotulo: props.perfilRotulo,
				acao: {
					rotulo: 'Nova simulação',
					icone: Calculator,
					aoClicar: props.aoNovaSimulacao,
				},
			}}
		>
			<Cabecalho
				titulo={props.saudacao}
				subtitulo={`${props.total} ${props.total === 1 ? 'processo atribuído' : 'processos atribuídos'} · ${props.esperamVoce.valor} esperam ação sua`}
			>
				<Seletor
					icone={Building2}
					nome="Filtrar por empreendimento"
					rotulo={rotuloDoFiltro(
						empreendimentos,
						props.empreendimentoId ?? null,
						'Todos os empreendimentos',
						'Empreendimento sem processo aberto',
					)}
					opcoes={empreendimentos}
					aoEscolher={id => props.aoFiltrarEmpreendimento?.(id || null)}
				/>
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="ESPERAM VOCÊ"
					icone={TriangleAlert}
					valor={String(props.esperamVoce.valor)}
					detalhe={props.esperamVoce.detalhe}
				/>
				<Indicador
					rotulo="EM ANÁLISE"
					icone={Clock3}
					valor={String(props.emAnalise.valor)}
					detalhe={props.emAnalise.detalhe}
				/>
				<Indicador
					rotulo="NÃO ESTÃO EM CONFORMIDADE"
					icone={UserRoundX}
					valor={String(props.pendencias.valor)}
					detalhe={props.pendencias.detalhe}
				/>
			</div>
			<Painel
				titulo="Sua fila"
				subtitulo="O que espera você, depois o que não está em conformidade, depois análise; em cada grupo, o parado há mais tempo primeiro"
				// com a fila vazia, "Ver todos os 0" levaria a uma lista vazia
				acao={
					props.total > 0
						? {
								// a fila (A07) não tem o recorte por empreendimento: com ele, o número não seria o dela
								rotulo: props.empreendimentoId ? 'Ver a fila inteira' : `Ver todos os ${props.total}`,
								href: '/dwhub/financiamentos',
							}
						: undefined
				}
			>
				<Tabela
					respiro={12}
					vazio={
						props.empreendimentoId
							? 'Nenhum processo seu neste empreendimento agora.'
							: 'Nenhum processo esperando por você agora.'
					}
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
						{ rotulo: 'UNIDADE', largura: 210 },
						{ rotulo: 'PROTOCOLO', largura: 130 },
						// 120: o título numa linha só. 220: cabe "Aguardando assinatura" (#93), mais longo que o pen.
						{ rotulo: 'PARADO HÁ', largura: 120, alinhar: 'right' },
						{ rotulo: 'ETAPA', largura: 220 },
						{ rotulo: 'AÇÃO', largura: 150 },
					]}
					linhas={props.processos.map(p => ({
						id: p.id,
						href: p.processoHref,
						celulas: [
							p.processoHref ? (
								<Link key="cliente" className="dwhub-celula-link" href={p.processoHref}>
									{p.cliente}
								</Link>
							) : (
								p.cliente
							),
							p.unidade,
							p.protocolo ?? '—',
							p.paradoHa,
							<Selo key="situacao" tom={SITUACAO_NA_FILA[p.situacao].tom}>
								{SITUACAO_NA_FILA[p.situacao].rotulo}
							</Selo>,
							p.href ? (
								<Link key="acao" className="dwhub-link" data-slot="link" href={p.href}>
									{ACAO_NA_FILA[p.acao]}
								</Link>
							) : (
								<span key="acao" className="dwhub-link" data-slot="link">
									{ACAO_NA_FILA[p.acao]}
								</span>
							),
						],
					}))}
				/>
			</Painel>
		</TelaHub>
	)
}
