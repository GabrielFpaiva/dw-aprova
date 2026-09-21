import { BadgeCheck, Calendar, CircleX, GitPullRequestArrow, Handshake, Plus, Repeat } from 'lucide-react'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { TelaHub } from '../TelaHub'

/** Uma solicitação de troca ou cancelamento esperando o administrador. Texto já formatado. */
export interface DecisaoPendente {
	id: string
	tipo: 'troca' | 'cancelamento'
	/** "Carlos Henrique Lima · de Vista Norte T1 · 302 para T1 · 610" */
	detalhe: string
	pedidoPor: string
	/** "há 3 h" */
	quando: string
}

export interface VisaoGeralAdminProps {
	iniciais: string
	periodo: string
	negociacoesAtivas: { valor: number; detalhe: string }
	vendasNoMes: { valor: number; detalhe: string }
	decisoes: DecisaoPendente[]
	/** "A mais antiga há 2 dias" */
	detalheDecisoes: string
	aoDecidir?: (id: string, decisao: 'aprovar' | 'recusar') => void
}

const TIPO = {
	troca: { titulo: 'Troca de unidade', icone: Repeat, tom: 'warn' },
	cancelamento: { titulo: 'Cancelamento', icone: CircleX, tom: 'danger' },
} as const

/** A01 · Admin — visão geral (MiSwS). */
export function VisaoGeralAdmin(props: VisaoGeralAdminProps) {
	const { decisoes } = props
	return (
		<TelaHub
			navbar={{
				ativa: 'visao-geral',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: { rotulo: 'Nova ação', icone: Plus },
			}}
		>
			<Cabecalho
				titulo="Visão geral"
				subtitulo={
					decisoes.length === 1 ? '1 decisão espera por você' : `${decisoes.length} decisões esperam por você`
				}
			>
				<Seletor icone={Calendar} rotulo={props.periodo} />
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="NEGOCIAÇÕES ATIVAS"
					icone={Handshake}
					valor={String(props.negociacoesAtivas.valor)}
					detalhe={props.negociacoesAtivas.detalhe}
				/>
				<Indicador
					rotulo="VENDAS NO MÊS"
					icone={BadgeCheck}
					valor={String(props.vendasNoMes.valor)}
					detalhe={props.vendasNoMes.detalhe}
				/>
				<Indicador
					rotulo="DECISÕES PENDENTES"
					icone={GitPullRequestArrow}
					valor={String(decisoes.length)}
					detalhe={props.detalheDecisoes}
				/>
			</div>
			<Painel
				titulo="Precisa da sua decisão"
				subtitulo="Trocas e cancelamentos que só o administrador decide"
				acao={{ rotulo: 'Ver tudo', href: '/dwhub/negociacoes' }}
			>
				{decisoes.map(decisao => {
					const tipo = TIPO[decisao.tipo]
					return (
						<div key={decisao.id} className="dwhub-decisao">
							<span className="dwhub-icone-tonal" data-tom={tipo.tom}>
								<tipo.icone size={18} />
							</span>
							<div className="dwhub-decisao-copy">
								<strong>{tipo.titulo}</strong>
								<span>{decisao.detalhe}</span>
							</div>
							<span className="dwhub-decisao-meta">{decisao.pedidoPor}</span>
							<span className="dwhub-decisao-meta">{decisao.quando}</span>
							<div className="dwhub-decisao-acoes">
								<Botao variante="recusar" aoClicar={() => props.aoDecidir?.(decisao.id, 'recusar')}>
									Recusar
								</Botao>
								<Botao variante="aprovar" aoClicar={() => props.aoDecidir?.(decisao.id, 'aprovar')}>
									Aprovar
								</Botao>
							</div>
						</div>
					)
				})}
			</Painel>
		</TelaHub>
	)
}
