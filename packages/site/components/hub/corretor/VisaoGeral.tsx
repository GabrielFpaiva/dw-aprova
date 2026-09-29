import { Handshake, TriangleAlert, Users } from 'lucide-react'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinhaDeLista } from '../LinhaDeLista'
import { Painel } from '../Painel'
import type { TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './conectadas/navbar'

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
	clientes: { valor: number; detalhe: string }
	negociacoes: { valor: number; detalhe: string }
	precisaDeVoce: { valor: number; detalhe: string }
	fila: ItemDaFila[]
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
			/>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="SEUS CLIENTES"
					icone={Users}
					valor={String(props.clientes.valor)}
					detalhe={props.clientes.detalhe}
				/>
				<Indicador
					rotulo="NEGOCIAÇÕES ATIVAS"
					icone={Handshake}
					valor={String(props.negociacoes.valor)}
					detalhe={props.negociacoes.detalhe}
				/>
				<Indicador
					rotulo="PRECISA DE VOCÊ"
					icone={TriangleAlert}
					valor={String(props.precisaDeVoce.valor)}
					detalhe={props.precisaDeVoce.detalhe}
				/>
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
