import { CREDENCIAIS, WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'

export function Fecho() {
	const { titulo, acao } = HOME.fecho
	return (
		<footer className="lp-fecho">
			<div className="lp-fecho-chamada">
				<h2>{titulo}</h2>
				<a className="btn btn-cta btn-pill" href={WHATSAPP}>
					{acao}
				</a>
			</div>
			<ul className="lp-credenciais">
				{CREDENCIAIS.map(c => (
					<li key={c.termo}>{c.detalhe ? `${c.termo} ${c.detalhe}` : c.termo}</li>
				))}
			</ul>
		</footer>
	)
}
