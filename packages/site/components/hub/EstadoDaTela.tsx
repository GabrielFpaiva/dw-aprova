import { type LucideIcon, RotateCw } from 'lucide-react'
import { Botao } from './Botao'
import { Esqueleto, EsqueletoDePainel } from './Esqueleto'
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
				<div className="dwhub-estado-erro" role="alert">
					<p className="dwhub-estado">Não foi possível carregar esta tela.</p>
					<TentarDeNovo />
				</div>
			) : (
				<div role="status">
					<span className="dwhub-sr">Carregando…</span>
					<Esqueleto />
				</div>
			)}
		</TelaHub>
	)
}

/**
 * Carregando ou erro antes de saber quem está no Hub (o perfil relendo, no `ExigePapel`): o quadro da
 * tela sem a navbar. Com ela, a navbar sem papel cairia no menu do administrador — e um corretor o
 * veria por um instante, ou de vez, no erro.
 */
export function EstadoSemPerfil({ erro }: { erro?: boolean }) {
	return (
		<div className="dwhub-tela">
			<div className="dwhub-tela-corpo">
				{erro ? (
					<div className="dwhub-estado-erro" role="alert">
						<p className="dwhub-estado">Não foi possível carregar o seu perfil.</p>
						<TentarDeNovo />
					</div>
				) : (
					<div role="status">
						<span className="dwhub-sr">Carregando…</span>
						<Esqueleto />
					</div>
				)}
			</div>
		</div>
	)
}

/** O carregando e o erro de um conteúdo que aparece dentro de uma aba, sem moldura de página. */
export function EstadoNaAba({ erro }: { erro?: Error }) {
	return erro ? (
		<div className="dwhub-estado-erro" role="alert">
			<p className="dwhub-erro">Não deu para carregar agora.</p>
			<TentarDeNovo />
		</div>
	) : (
		<div role="status">
			<span className="dwhub-sr">Carregando…</span>
			<EsqueletoDePainel linhas={3} />
		</div>
	)
}

/**
 * O que fazer com o erro de leitura: tentar de novo recarrega a página (o cache do SWR também), em
 * vez de só pedir que a pessoa descubra o F5 sozinha.
 */
function TentarDeNovo() {
	return (
		<Botao variante="secundario" icone={RotateCw} aoClicar={() => window.location.reload()}>
			Tentar de novo
		</Botao>
	)
}
