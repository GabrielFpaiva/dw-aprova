import { Mapa } from '@/components/colaboradores/Mapa'
import { Marco } from '@/components/colaboradores/Marco'
import { Retrato } from '@/components/colaboradores/Retrato'
import { TracoCasa } from '@/components/colaboradores/TracoCasa'
import { CORRETORES, FOTO_CONJUNTA, MANIFESTO, TRILHA } from '@/lib/corretores'

/**
 * A trilha: dois capítulos e o encontro.
 *
 * Os dois corretores saem de um `.map` e não de dois blocos escritos à mão. A §5 da spec é
 * explícita em que nenhum perfil pode parecer principal ou subordinado, e dois blocos
 * separados divergem com o tempo — basta alguém editar um só.
 */
export function Trilha() {
	return (
		<section className="story-section trilha" aria-labelledby="trilha-titulo">
			<div className="shell">
				<div className="story-revela">
					<p className="story-kicker">{TRILHA.kicker}</p>
					<h2 id="trilha-titulo">{TRILHA.titulo}</h2>
				</div>

				<Mapa>
					{CORRETORES.map((corretor, i) => (
						<Marco
							indice={i}
							kicker={`Capítulo ${String(i + 1).padStart(2, '0')}`}
							titulo={corretor.nome}
							lado={i % 2 === 0 ? 'esquerda' : 'direita'}
							key={corretor.slug}
							resumo={
								<>
									<Retrato
										foto={corretor.fotoRetrato}
										alt={corretor.fotoAlt}
										foco={corretor.focoRetrato}
										iniciais={corretor.iniciais}
									/>
									<p className="cargo">{corretor.cargo}</p>
									<p className="frase-pessoal">{corretor.frase}</p>
								</>
							}
						>
							<p className="historia">{corretor.historia}</p>
							<p className="creci">{corretor.creci}</p>
						</Marco>
					))}

					<Marco
						indice={CORRETORES.length}
						kicker="Onde os caminhos se encontram"
						titulo={MANIFESTO.titulo[0]}
						lado="esquerda"
						resumo={
							<>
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
								<p className="manifesto">{MANIFESTO.titulo[1]}</p>
							</>
						}
					>
						<p className="historia">{MANIFESTO.apoio}</p>
					</Marco>
				</Mapa>
			</div>
		</section>
	)
}
