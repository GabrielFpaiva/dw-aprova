import type { LucideIcon } from 'lucide-react'
import { Esqueleto } from './Esqueleto'
import type { NavbarProps } from './Navbar'
import { TelaHub } from './TelaHub'

/**
 * Carregando ou erro de uma tela do Hub, dentro do mesmo quadro. Carregando segue o G03: a navbar
 * fica e só o corpo vira esqueleto.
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
			{erro ? (
				<p className="dwhub-estado" role="alert">
					Não foi possível carregar esta tela. Recarregue a página para tentar de novo.
				</p>
			) : (
				<div role="status">
					<span className="dwhub-sr">Carregando…</span>
					<Esqueleto />
				</div>
			)}
		</TelaHub>
	)
}

/** O carregando e o erro de um conteúdo que aparece dentro de uma aba, sem moldura de página. */
export function EstadoNaAba({ erro }: { erro?: Error }) {
	return (
		<p className={erro ? 'dwhub-erro' : 'dwhub-estado'} role={erro ? 'alert' : 'status'}>
			{erro ? 'Não deu para carregar agora. Recarregue a página.' : 'Carregando…'}
		</p>
	)
}
