import type { ReactNode } from 'react'
import { Navbar, type NavbarProps } from './Navbar'
import './catalogo.css'

/** O quadro de toda tela do Hub: fundo, padding 24, gap 20 e a navbar no topo. */
export function TelaHub({ navbar, children }: { navbar: NavbarProps; children: ReactNode }) {
	return (
		<div className="dwhub-tela">
			<Navbar {...navbar} />
			{children}
		</div>
	)
}
