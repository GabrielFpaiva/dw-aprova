/** O fecho navy das rotas internas (pen L03.6/L05.4): rótulo, chamada e a pílula, sem ícone. */
export function FechoDaRota({
	rotulo,
	titulo,
	acao,
	href,
}: {
	rotulo: string
	titulo: string
	acao: string
	href: string
}) {
	return (
		<section className="lp-fecho-rota" aria-label={rotulo}>
			<div className="lp-fecho-rota-chamada lp-revela">
				<div className="lp-fecho-rota-texto">
					<p className="lp-rotulo">{rotulo}</p>
					<h2>{titulo}</h2>
				</div>
				<a className="btn btn-cta btn-pill" href={href}>
					{acao}
				</a>
			</div>
		</section>
	)
}
