import { AlarmClock, CircleCheck, Funnel, Inbox, Plus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Abas } from '../Abas'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import type { NavbarProps } from '../Navbar'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import {
	CANAL_DO_PEDIDO,
	ESTADO_DO_PEDIDO,
	type EstadoDoPedido,
	TIPO_DO_PEDIDO,
	type TipoDoPedido,
} from './rotulosDoPedido'

export type AbaDePedidos = 'TODOS' | 'ABERTOS' | 'AGUARDANDO_TITULAR' | 'RESPONDIDOS' | 'RECUSADOS'

const ABAS: { id: AbaDePedidos; rotulo: string }[] = [
	{ id: 'TODOS', rotulo: 'Todos' },
	{ id: 'ABERTOS', rotulo: 'Abertos' },
	{ id: 'AGUARDANDO_TITULAR', rotulo: 'Aguardando titular' },
	{ id: 'RESPONDIDOS', rotulo: 'Respondidos' },
	{ id: 'RECUSADOS', rotulo: 'Recusados' },
]

export interface PedidoNaFila {
	id: string
	/** "Marcos Vieira · lead" já montado. */
	titular: string
	tipo: TipoDoPedido
	canal: keyof typeof CANAL_DO_PEDIDO
	/** "10/09" */
	recebidoEm: string
	/** "2 d", "pausado", "vencido" ou "—". */
	prazo: string
	/** `urgente`: até 3 dias ou vencido, em vermelho. `pausado`: apagado. */
	tomDoPrazo?: 'urgente' | 'pausado'
	estado: EstadoDoPedido
	href?: string
}

/** O rótulo do filtro de tipo sem tipo escolhido; com qualquer outro, o filtro está ligado. */
export const TODOS_OS_TIPOS = 'Todos os tipos'

export interface PedidosDoTitularProps {
	iniciais: string
	/** O rótulo do filtro de tipo: `TODOS_OS_TIPOS` ou o nome do tipo escolhido. */
	filtroDeTipo: string
	abertos: { valor: number; detalhe: string }
	vencendo: { valor: number; detalhe: string }
	respondidosNoMes: { valor: number; detalhe: string }
	contagem: Record<AbaDePedidos, number>
	abaAtiva: AbaDePedidos
	pedidos: PedidoNaFila[]
	busca?: string
	aoBuscar?: (busca: string) => void
	aoTrocarAba?: (aba: AbaDePedidos) => void
	aoFiltrarTipo?: () => void
	/** Abre o A15.1: nunca falta, o botão da navbar sempre age (spec 2026-09-25, decisão 3). */
	aoRegistrar: () => void
	/** Os pedidos de exclusão do app que esperam acolhimento, acima dos indicadores. */
	pedidosDoApp?: ReactNode
	/** O A15.1, por cima da fila. */
	dialogo?: ReactNode
	/** Só para a story do menu do avatar aberto (G · Menu do perfil, cjkut). */
	menuDoPerfil?: NavbarProps['menuDoPerfil']
}

/** A15 · Admin — pedidos do titular (LlKRv). */
export function PedidosDoTitular(props: PedidosDoTitularProps) {
	return (
		<TelaHub
			navbar={{
				iniciais: props.iniciais,
				acao: { rotulo: 'Registrar pedido', icone: Plus, aoClicar: props.aoRegistrar },
				menuDoPerfil: props.menuDoPerfil,
			}}
		>
			<Cabecalho
				titulo="Pedidos do titular"
				subtitulo="Cópia, correção e eliminação de dados pedidas pelo próprio titular · prazo de 15 dias corridos"
			>
				<Seletor
					icone={Funnel}
					rotulo={props.filtroDeTipo}
					ativo={props.filtroDeTipo !== TODOS_OS_TIPOS}
					// ligado com um tipo escolhido (125-A, C-1 e D-5); em "todos" não
					aoClicar={props.aoFiltrarTipo}
				/>
			</Cabecalho>
			{props.pedidosDoApp}
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="PEDIDOS ABERTOS"
					icone={Inbox}
					valor={String(props.abertos.valor)}
					detalhe={props.abertos.detalhe}
				/>
				<Indicador
					rotulo="VENCEM EM ATÉ 3 DIAS"
					icone={AlarmClock}
					valor={String(props.vencendo.valor)}
					detalhe={props.vencendo.detalhe}
				/>
				<Indicador
					rotulo="RESPONDIDOS NO MÊS"
					icone={CircleCheck}
					valor={String(props.respondidosNoMes.valor)}
					detalhe={props.respondidosNoMes.detalhe}
				/>
			</div>
			<Abas
				gap={16}
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDePedidos)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			>
				<Busca
					placeholder="Buscar titular ou CPF"
					largura={220}
					valor={props.busca}
					aoMudar={props.aoBuscar}
				/>
			</Abas>
			<Painel titulo="Pedidos" subtitulo="Ordenados pelo prazo, o mais urgente primeiro">
				<Tabela
					respiro={12}
					vazio={
						props.busca
							? 'Nenhum pedido com esse nome.'
							: props.abaAtiva === 'TODOS'
								? 'Nenhum pedido do titular registrado.'
								: 'Nenhum pedido nesta situação.'
					}
					colunas={[
						{ rotulo: 'TITULAR', destaque: true },
						{ rotulo: 'TIPO', largura: 210 },
						{ rotulo: 'CANAL', largura: 120 },
						{ rotulo: 'RECEBIDO EM', largura: 130 },
						{ rotulo: 'PRAZO', largura: 100, alinhar: 'right' },
						{ rotulo: 'SITUAÇÃO', largura: 210 },
					]}
					linhas={props.pedidos.map(pedido => ({
						id: pedido.id,
						href: pedido.href,
						celulas: [
							pedido.href ? (
								<Link key="titular" className="dwhub-celula-link" href={pedido.href}>
									{pedido.titular}
								</Link>
							) : (
								pedido.titular
							),
							TIPO_DO_PEDIDO[pedido.tipo],
							CANAL_DO_PEDIDO[pedido.canal],
							pedido.recebidoEm,
							<span key="prazo" className="dwhub-prazo" data-tom={pedido.tomDoPrazo}>
								{pedido.prazo}
							</span>,
							<Selo key="estado" tom={ESTADO_DO_PEDIDO[pedido.estado].tom}>
								{ESTADO_DO_PEDIDO[pedido.estado].rotulo}
							</Selo>,
						],
					}))}
				/>
			</Painel>
			<AnimatePresence>{props.dialogo}</AnimatePresence>
		</TelaHub>
	)
}
