import { RevelaLinhas } from '@/components/motion/RevelaLinhas'

/** O fecho navy das rotas internas (pen L03.6/L05.4): rótulo, chamada e a pílula, sem ícone. A chamada entra linha a linha. */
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
			<div className="lp-fecho-rota-chamada">
				<div className="lp-fecho-rota-texto">
					<RevelaLinhas texto={rotulo} como="p" className="lp-rotulo" />
					<RevelaLinhas texto={titulo} atraso={0.1} />
				</div>
				<a className="btn btn-cta btn-pill" href={href}>
					{acao}
				</a>
			</div>
		</section>
	)
}
