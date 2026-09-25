import type { LucideIcon } from 'lucide-react'
import type { NavbarProps } from './Navbar'
import { TelaHub } from './TelaHub'

/**
 * Carregando ou erro de uma tela do Hub, dentro do mesmo quadro. O pen tem um catálogo de
 * estados transversais (G03) fora desta task; isto é o mínimo até ele entrar.
 */
export function EstadoDaTela({
	navbar,
	erro,
}: {
	navbar: Omit<NavbarProps, 'acao'> & { acao?: { rotulo: string; icone: LucideIcon } }
	erro?: Error
}) {
	// Carregando e erro não agem: a ação da navbar aparece, mas desenhada desabilitada.
	const acao = navbar.acao
		? { rotulo: navbar.acao.rotulo, icone: navbar.acao.icone, desabilitado: true as const }
		: undefined
	return (
		<TelaHub navbar={{ ...navbar, acao }}>
			<p className="dwhub-estado" role={erro ? 'alert' : 'status'}>
				{erro
					? 'Não foi possível carregar esta tela. Recarregue a página para tentar de novo.'
					: 'Carregando…'}
			</p>
		</TelaHub>
	)
}
