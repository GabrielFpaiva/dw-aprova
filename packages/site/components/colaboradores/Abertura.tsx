import { Retrato } from '@/components/colaboradores/Retrato'
import { ABERTURA_COLABORADORES, CORRETORES } from '@/lib/corretores'

/**
 * Cena 1 — abertura dividida.
 *
 * Os dois nomes ancorados nas bordas e a frase no centro. A §5 permite que os nomes
 * extrapolem as bordas, mas rosto e informação essencial não.
 */
export function Abertura() {
	const [diego, william] = CORRETORES
	return (
		<section className="cena abertura" data-cena="abertura">
			<div className="abertura-metade" data-lado="esquerda">
				<Retrato
					foto={diego.fotoRetrato}
					alt={diego.fotoAlt}
					foco={diego.focoRetrato}
					iniciais={diego.iniciais}
				/>
				<p className="abertura-nome">{diego.nome}</p>
			</div>

			<div className="abertura-metade" data-lado="direita">
				<Retrato
					foto={william.fotoRetrato}
					alt={william.fotoAlt}
					foco={william.focoRetrato}
					iniciais={william.iniciais}
				/>
				<p className="abertura-nome">{william.nome}</p>
			</div>

			<div className="abertura-centro">
				<h1>{ABERTURA_COLABORADORES.frase}</h1>
				<p className="abertura-convite">{ABERTURA_COLABORADORES.convite}</p>
			</div>

			{/* a linha e decorativa: ela representa o caminho, mas nao carrega informacao */}
			<span className="linha-verde" aria-hidden="true" />
		</section>
	)
}
