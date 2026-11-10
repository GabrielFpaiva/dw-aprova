import { Calendar, Handshake, TriangleAlert, Users } from 'lucide-react'
import { opcoesDePeriodo, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { Cabecalho } from '../Cabecalho'
import { CartaoDePreAprovacoes } from '../CartaoDePreAprovacoes'
import { Indicador } from '../Indicador'
import { LinhaDeLista } from '../LinhaDeLista'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import type { TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './conectadas/navbar'

/** As janelas do seletor de período (`PERIODOS_DA_VISAO_GERAL`, na API); o pen abre em 30 dias. */
export const PERIODOS_DA_B01 = ['7', '30', '90'] as const
export type PeriodoDaB01 = (typeof PERIODOS_DA_B01)[number]
const PERIODOS = opcoesDePeriodo(PERIODOS_DA_B01)

/** Uma linha da fila do dia, com o texto já pronto. */
export interface ItemDaFila {
	id: string
	iniciais: string
	cliente: string
	/** "Lead sem contato desde a captura · Reserva do Vale" */
	detalhe: string
	/** "há 2 dias", "amanhã" */
	quando: string
	selo: { tom: TomSelo; rotulo: string }
	href: string
}

export interface VisaoGeralCorretorProps {
	iniciais: string
	/** "Bom dia, Marina" */
	saudacao: string
	/** O seletor de período (task 20): a janela dos clientes que entraram. */
	periodo: PeriodoDaB01
	aoTrocarPeriodo?: (periodo: PeriodoDaB01) => void
	clientes: { valor: number; detalhe: string }
	negociacoes: { valor: number; detalhe: string }
	precisaDeVoce: { valor: number; detalhe: string }
	fila: ItemDaFila[]
	/**
	 * Quantos clientes do app esperam a pré-aprovação (task 29, frente 4): o cartão que abre a fila (TFrcJ, P18).
	 * Com zero, ou sem a leitura, o cartão some.
	 */
	preAprovacoes?: number
	/** O "Novo lead" da navbar (task 18): abre o diálogo de cadastro. Sem ele, o botão fica desligado. */
	aoNovoLead?: () => void
}

/** B01 · Corretor — visão geral (xaHtp). */
export function VisaoGeralCorretor(props: VisaoGeralCorretorProps) {
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'visao-geral',
				iniciais: props.iniciais,
				acao: acaoNovoLead(props.aoNovoLead),
			}}
		>
			<Cabecalho
				titulo={props.saudacao}
				subtitulo={
					props.precisaDeVoce.valor === 1
						? '1 item precisa de você hoje'
						: `${props.precisaDeVoce.valor} itens precisam de você hoje`
				}
			>
				<Seletor
					icone={Calendar}
					nome="Período"
					rotulo={rotuloDoFiltro(PERIODOS, props.periodo, 'Últimos 30 dias')}
					opcoes={PERIODOS}
					aoEscolher={id => props.aoTrocarPeriodo?.(id as PeriodoDaB01)}
				/>
			</Cabecalho>
			<div className="dwhub-lado-a-lado">
				<div className="dwhub-indicadores">
					<Indicador
						rotulo="SEUS CLIENTES"
						tom="info"
						icone={Users}
						valor={String(props.clientes.valor)}
						detalhe={props.clientes.detalhe}
					/>
					<Indicador
						rotulo="NEGOCIAÇÕES ATIVAS"
						tom="info"
						icone={Handshake}
						valor={String(props.negociacoes.valor)}
						detalhe={props.negociacoes.detalhe}
					/>
					<Indicador
						rotulo="PRECISA DE VOCÊ"
						tom="warn"
						icone={TriangleAlert}
						valor={String(props.precisaDeVoce.valor)}
						detalhe={props.precisaDeVoce.detalhe}
					/>
				</div>
				<CartaoDePreAprovacoes quantidade={props.preAprovacoes ?? 0} />
			</div>
			<Painel
				titulo="Sua fila de hoje"
				subtitulo="Ordenada por urgência e tempo de espera"
				acao={{ rotulo: 'Ver tudo', href: '/dwhub/clientes' }}
			>
				<div className="dwhub-lista">
					{props.fila.length === 0 ? <p className="dwhub-vazio">Ninguém na sua fila agora.</p> : null}
					{props.fila.map(item => (
						<LinhaDeLista
							key={item.id}
							iniciais={item.iniciais}
							titulo={item.cliente}
							detalhe={item.detalhe}
							quando={item.quando}
							selo={item.selo}
							href={item.href}
						/>
					))}
				</div>
			</Painel>
		</TelaHub>
	)
}
