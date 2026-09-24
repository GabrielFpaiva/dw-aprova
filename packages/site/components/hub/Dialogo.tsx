import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Botao } from './Botao'

export type TomDoIcone = 'navy' | 'warn' | 'green' | 'danger'

export interface DialogoProps {
	/** Onde o pen põe o diálogo (`data-topo`); cada valor tem a sua regra em `catalogo.css`. */
	topo: number
	icone: LucideIcon
	tom: TomDoIcone
	titulo: string
	subtitulo: string
	primario: { rotulo: string; icone: LucideIcon; desabilitado?: boolean; aoClicar?: () => void }
	aoCancelar?: () => void
	/** A mensagem de erro da API, acima do rodapé. */
	erro?: string
	children: ReactNode
}

/**
 * A casca dos diálogos do Hub: o diálogo do B03/C07 (rH3fM), corpo com gap 18. Nasceu com os
 * pedidos do titular (`admin/DialogosDoPedido.tsx`) e passou a ser de todos na fase 1E, com os
 * diálogos da negociação do corretor.
 */
export function Dialogo(props: DialogoProps) {
	const Icone = props.icone
	return (
		<div className="dwhub-fundo-escurecido" data-topo={props.topo}>
			<div className="dwhub-dialogo" role="dialog" aria-modal="true" aria-labelledby="dwhub-dialogo-titulo">
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom={props.tom === 'navy' ? undefined : props.tom}>
						<Icone size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id="dwhub-dialogo-titulo">{props.titulo}</h2>
						<p>{props.subtitulo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo" data-respiro="18">
					{props.children}
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" aoClicar={props.aoCancelar}>
						Cancelar
					</Botao>
					<Botao
						variante="primario"
						icone={props.primario.icone}
						desabilitado={props.primario.desabilitado}
						aoClicar={props.primario.aoClicar}
					>
						{props.primario.rotulo}
					</Botao>
				</footer>
			</div>
		</div>
	)
}
