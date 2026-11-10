import { BriefcaseBusiness, KeyRound, Landmark, type LucideIcon, Mail, ShieldUser, UserX } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { CartaoDePreAprovacoes } from '../CartaoDePreAprovacoes'
import { Colunas } from '../Colunas'
import { Indicador } from '../Indicador'
import type { ItemDoMenuDePerfil } from '../MenuDePerfil'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'
import { acaoNovoLead, NAVBAR_DO_GERENTE } from './navbar'

/** Uma linha de um dos três blocos: o que espera o Gerente e para onde ela leva. Texto já formatado. */
export interface PendenciaDoGerente {
	id: string
	/** A negociação (desistência) ou o pedido do titular (A16). A liberação não leva: decide na linha. */
	href?: string
	/** O cliente ou o titular. */
	titulo: string
	/** "Pedido por Marina Souza · reenviar a matrícula ao cartório" */
	detalhe: string
	/** "há 3 h", ou o prazo do pedido do titular ("2 d", "vencido"). */
	quando: string
	/** Prazo do titular a 3 dias ou vencido: em vermelho. */
	urgente?: boolean
}

export interface VisaoGeralGerenteProps {
	iniciais: string
	/** "6 pedidos esperam por você" */
	subtitulo: string
	equipe: {
		corretores: { valor: number; detalhe: string }
		correspondentes: { valor: number; detalhe: string }
		convites: { valor: number; detalhe: string }
	}
	liberacoes: PendenciaDoGerente[]
	desistencias: PendenciaDoGerente[]
	pedidosDoTitular: PendenciaDoGerente[]
	/**
	 * Quantos clientes do app esperam a pré-aprovação (task 29, frente 4), inclusive os sem corretor (J1): o cartão
	 * que abre a fila (TFrcJ, P18). Com zero, ou sem a leitura, o cartão some.
	 */
	preAprovacoes?: number
	/** Liberar ou recusar um pedido de liberação de acesso (decisão 12). */
	aoDecidirLiberacao?: (id: string, decisao: 'aprovar' | 'recusar') => void
	/**
	 * O "Novo lead" (decisão de 30/09, task 18). Sem ele, a navbar fica como o pen desenha a A01, sem
	 * botão verde.
	 */
	aoNovoLead?: () => void
	/** A decisão em andamento (`"<id>:<decisao>"`): o botão dela gira. */
	decidindo?: string | null
	/** A recusa da API ao decidir, no aviso flutuante. */
	erro?: string
	/** Só para a story do menu aberto (D02). */
	menuDoPerfil?: { itens: readonly ItemDoMenuDePerfil[]; aberto: boolean }
	/** O diálogo aberto por cima da tela: autorizar ou recusar o acesso. */
	sobreposicao?: ReactNode
}

function Pendencias(props: {
	itens: PendenciaDoGerente[]
	icone: LucideIcon
	tom: 'info' | 'danger' | 'warn'
	/** O rótulo do link para `href`, ou as ações que a linha mostra no lugar dele. */
	acao: string | ((item: PendenciaDoGerente) => ReactNode)
	vazio: string
}) {
	if (props.itens.length === 0) return <p className="dwhub-vazio">{props.vazio}</p>
	const Icone = props.icone
	return props.itens.map(item => (
		<div key={item.id} className="dwhub-decisao">
			<span className="dwhub-icone-tonal" data-tom={props.tom}>
				<Icone size={18} />
			</span>
			<div className="dwhub-decisao-copy">
				<strong>{item.titulo}</strong>
				<span>{item.detalhe}</span>
			</div>
			<span className="dwhub-decisao-meta" data-tom={item.urgente ? 'urgente' : undefined}>
				{item.quando}
			</span>
			{typeof props.acao === 'string' ? (
				item.href ? (
					<Link className="dwhub-painel-acao" href={item.href}>
						{props.acao}
					</Link>
				) : (
					<span className="dwhub-painel-acao">{props.acao}</span>
				)
			) : (
				props.acao(item)
			)}
		</div>
	))
}

/**
 * D01 · Gerente — visão geral (GdHgq), no lugar da A01 (spec do Hub sem admin, "Telas › Gerente"). O que
 * pede o Gerente: a equipe, as liberações de acesso ao documento depois do prazo (decisão 12), os avisos
 * de desistência depois do contrato (7a) e os pedidos do titular que vencem em até 3 dias. A liberação
 * ele decide na própria linha; as outras levam aonde ele age.
 */
export function VisaoGeralGerente(props: VisaoGeralGerenteProps) {
	const { equipe } = props
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_GERENTE,
				ativa: 'visao-geral',
				iniciais: props.iniciais,
				menuDoPerfil: props.menuDoPerfil,
				...(props.aoNovoLead ? { acao: acaoNovoLead(props.aoNovoLead) } : {}),
			}}
		>
			<Cabecalho titulo="Visão geral" subtitulo={props.subtitulo} />
			<div className="dwhub-lado-a-lado">
				<div className="dwhub-indicadores">
					<Indicador
						rotulo="CORRETORES ATIVOS"
						tom="info"
						icone={BriefcaseBusiness}
						valor={String(equipe.corretores.valor)}
						detalhe={equipe.corretores.detalhe}
					/>
					<Indicador
						rotulo="CORRESPONDENTES ATIVOS"
						tom="info"
						icone={Landmark}
						valor={String(equipe.correspondentes.valor)}
						detalhe={equipe.correspondentes.detalhe}
					/>
					<Indicador
						rotulo="CONVITES PENDENTES"
						tom="warn"
						icone={Mail}
						valor={String(equipe.convites.valor)}
						detalhe={equipe.convites.detalhe}
					/>
				</div>
				<CartaoDePreAprovacoes quantidade={props.preAprovacoes ?? 0} />
			</div>
			<Colunas
				larguraLateral={460}
				lateral={
					<Painel
						titulo="Pedidos do titular"
						subtitulo="Vencem em até 3 dias, vencidos primeiro"
						acao={{ rotulo: 'Ver todos', href: '/dwhub/pedidos-do-titular' }}
					>
						<Pendencias
							itens={props.pedidosDoTitular}
							icone={ShieldUser}
							tom="warn"
							acao="Abrir"
							vazio="Nenhum pedido vence nos próximos 3 dias."
						/>
					</Painel>
				}
			>
				<Painel titulo="Pedidos de acesso" subtitulo="Documentos pedidos depois do prazo · só você autoriza">
					<Pendencias
						itens={props.liberacoes}
						icone={KeyRound}
						tom="info"
						acao={item => (
							<div className="dwhub-decisao-acoes">
								<Botao
									variante="recusar"
									carregando={props.decidindo === `${item.id}:recusar`}
									aoClicar={() => props.aoDecidirLiberacao?.(item.id, 'recusar')}
								>
									Recusar acesso
								</Botao>
								<Botao
									variante="aprovar"
									carregando={props.decidindo === `${item.id}:aprovar`}
									aoClicar={() => props.aoDecidirLiberacao?.(item.id, 'aprovar')}
								>
									Autorizar acesso
								</Botao>
							</div>
						)}
						vazio="Nenhum corretor pediu acesso a documento depois do prazo."
					/>
				</Painel>
				<Painel titulo="Avisos de desistência" subtitulo="Contrato assinado · só você cancela a negociação">
					<Pendencias
						itens={props.desistencias}
						icone={UserX}
						tom="danger"
						acao="Ver negociação"
						vazio="Nenhum cliente com contrato assinado quer desistir."
					/>
				</Painel>
			</Colunas>
			{props.erro ? (
				<p className="dwhub-erro dwhub-erro-flutuante" role="alert">
					{props.erro}
				</p>
			) : null}
			<AnimatePresence>{props.sobreposicao}</AnimatePresence>
		</TelaHub>
	)
}
