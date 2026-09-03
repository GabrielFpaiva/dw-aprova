import { Retrato } from '@/components/colaboradores/Retrato'
import { CORRETORES } from '@/lib/corretores'

/**
 * Cenas 2 e 3 — as duas trajetórias.
 *
 * Mesma hierarquia para os dois, na mesma ordem e com o mesmo peso: a §5 é explícita em que
 * nenhum perfil pode parecer principal ou subordinado. Por isso é um `.map`, e não dois
 * blocos escritos à mão que podem divergir com o tempo.
 */
export function Trajetorias() {
	return (
		<>
			{CORRETORES.map((corretor, i) => (
				<section
					className="cena trajetoria"
					data-cena={corretor.slug}
					data-lado={i === 0 ? 'esquerda' : 'direita'}
					key={corretor.slug}
				>
					<div className="trajetoria-retrato">
						<Retrato
							foto={corretor.fotoRetrato}
							alt={corretor.fotoAlt}
							foco={corretor.focoRetrato}
							iniciais={corretor.iniciais}
						/>
					</div>

					<div className="trajetoria-texto">
						<p className="capitulo">
							{String(i + 1).padStart(2, '0')} — {corretor.nome}
						</p>
						<p className="cargo">{corretor.cargo}</p>
						<h2 className="frase-pessoal">{corretor.frase}</h2>
						<p className="historia">{corretor.historia}</p>
						<p className="creci">{corretor.creci}</p>
					</div>
				</section>
			))}
		</>
	)
}
