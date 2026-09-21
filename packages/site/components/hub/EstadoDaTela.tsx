import type { NavbarProps } from './Navbar'
import { TelaHub } from './TelaHub'

/**
 * Carregando ou erro de uma tela do Hub, dentro do mesmo quadro. O pen tem um catálogo de
 * estados transversais (G03) fora desta task; isto é o mínimo até ele entrar.
 */
export function EstadoDaTela({ navbar, erro }: { navbar: NavbarProps; erro?: Error }) {
	return (
		<TelaHub navbar={navbar}>
			<p className="dwhub-estado" role={erro ? 'alert' : 'status'}>
				{erro
					? 'Não foi possível carregar esta tela. Recarregue a página para tentar de novo.'
					: 'Carregando…'}
			</p>
		</TelaHub>
	)
}
