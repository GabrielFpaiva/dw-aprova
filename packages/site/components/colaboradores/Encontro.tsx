import { Retrato } from '@/components/colaboradores/Retrato'
import { TracoCasa } from '@/components/colaboradores/TracoCasa'
import { FOTO_CONJUNTA, MANIFESTO } from '@/lib/corretores'

/**
 * Cena 4 — quando os caminhos se encontram. É a assinatura visual da página.
 *
 * A foto continua sendo o elemento dominante: a casa é traço fino por cima, não ilustração.
 */
export function Encontro() {
	return (
		<section className="cena encontro" data-cena="encontro">
			<div className="encontro-foto">
				<Retrato
					foto={FOTO_CONJUNTA.foto}
					alt={FOTO_CONJUNTA.alt}
					foco={FOTO_CONJUNTA.foco}
					iniciais={FOTO_CONJUNTA.iniciais}
					formato="conjunto"
				/>
				<TracoCasa />
			</div>

			<div className="encontro-texto">
				<h2>
					{MANIFESTO.titulo.map(linha => (
						<span key={linha}>{linha}</span>
					))}
				</h2>
				<p>{MANIFESTO.apoio}</p>
			</div>
		</section>
	)
}
