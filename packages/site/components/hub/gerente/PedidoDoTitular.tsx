import type { LucideIcon } from 'lucide-react'
import { Plus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import type { ReactNode } from 'react'
import { Botao, type VarianteBotao } from '../Botao'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Colunas } from '../Colunas'
import { Historico, type ItemDoHistorico } from '../Historico'
import { ListaDados } from '../ListaDados'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'

export interface AcaoDoPedido {
	rotulo: string
	icone: LucideIcon
	variante: Extract<VarianteBotao, 'primario' | 'secundario'>
	aoClicar?: () => void
	/** Enquanto a chamada anda: o segundo clique não manda o mesmo e-mail duas vezes. */
	desabilitado?: boolean
	/** A ação em andamento: o anel gira no botão. */
	carregando?: boolean
}

export interface PedidoDoTitularProps {
	iniciais: string
	titular: { iniciais: string }
	/** "Eliminação de dados · Ana Paula Santos" */
	titulo: string
	/** "Vence em 2 dias · 25/09", "Aguardando titular", "Respondido em 18/09". */
	situacao: { texto: string; tom: TomSelo }
	/** "Recebido em 10/09 por WhatsApp  ·  registrado por …  ·  identidade conferida pelo …" */
	dados: string
	/** A ação principal por último, como no pen ("Recusar pedido", "Enviar resposta"). */
	acoes: AcaoDoPedido[]
	pedido: { rotulo: string; valor: string; tom?: 'danger' | 'apagado' }[]
	/** Onde o titular está no negócio — negociação, processo, contrato, corretor, correspondente. */
	situacaoDoTitular: { rotulo: string; valor: string; tom?: 'apagado' }[]
	/** O "Abrir cliente": a A04 do titular. Nulo no lead da página de contato (task 75), que não tem cliente. */
	hrefDoCliente: string | null
	historico: ItemDoHistorico[]
	aoComentar?: () => void
	/** Abre o A15.1: nunca falta, o botão da navbar sempre age (spec 2026-09-25, decisão 3). */
	aoRegistrar: () => void
	/** Um dos diálogos (A16.1, A16.2, A16.4, A16.5), por cima da tela. */
	dialogo?: ReactNode
	/** A coluna da esquerda: a descrição do pedido, ou o formulário da correção (A16.3). */
	children: ReactNode
}

/** A16 · Admin — pedido do titular (prOQ7): cabeçalho, coluna do tipo, "Pedido" e histórico. */
export function PedidoDoTitular(props: PedidoDoTitularProps) {
	return (
		<TelaHub
			navbar={{
				iniciais: props.iniciais,
				acao: { rotulo: 'Registrar pedido', icone: Plus, aoClicar: props.aoRegistrar },
			}}
		>
			<CabecalhoEntidade
				iniciais={props.titular.iniciais}
				nome={props.titulo}
				selo={<Selo tom={props.situacao.tom}>{props.situacao.texto}</Selo>}
				dados={props.dados}
			>
				{props.acoes.map(acao => (
					<Botao
						key={acao.rotulo}
						variante={acao.variante}
						icone={acao.icone}
						desabilitado={acao.desabilitado}
						carregando={acao.carregando}
						aoClicar={acao.aoClicar}
					>
						{acao.rotulo}
					</Botao>
				))}
			</CabecalhoEntidade>
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo="Pedido" subtitulo="Feito pelo próprio titular dos dados">
							<ListaDados dados={props.pedido} respiro={8} />
						</Painel>
						<Painel
							titulo="Situação do titular"
							subtitulo="Onde o titular está no negócio"
							acao={props.hrefDoCliente ? { rotulo: 'Abrir cliente', href: props.hrefDoCliente } : undefined}
						>
							<ListaDados dados={props.situacaoDoTitular} respiro={8} />
						</Painel>
						<Painel
							titulo="Histórico do atendimento"
							subtitulo="Inclui os comentários internos"
							compacto
							acao={{ rotulo: 'Comentar', aoClicar: props.aoComentar }}
						>
							<Historico itens={props.historico} />
						</Painel>
					</>
				}
			>
				{props.children}
			</Colunas>
			<AnimatePresence>{props.dialogo}</AnimatePresence>
		</TelaHub>
	)
}
