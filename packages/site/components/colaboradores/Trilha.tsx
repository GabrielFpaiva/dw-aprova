import { Mapa } from '@/components/colaboradores/Mapa'
import { Marco } from '@/components/colaboradores/Marco'
import { Retrato } from '@/components/colaboradores/Retrato'
import { TracoCasa } from '@/components/colaboradores/TracoCasa'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { CORRETORES, FOTO_CONJUNTA, MANIFESTO, TRILHA } from '@/lib/corretores'
import { emDoisTons } from '@/lib/home'

const TITULO = emDoisTons(TRILHA.titulo, 'De onde cada um veio')

/**
 * A trilha: dois capítulos e o encontro.
 *
 * Os dois corretores saem de um `.map` e não de dois blocos escritos à mão. A §5 da spec é
 * explícita em que nenhum perfil pode parecer principal ou subordinado, e dois blocos
 * separados divergem com o tempo — basta alguém editar um só.
 */
export function Trilha({ movimento }: { movimento?: boolean } = {}) {
	return (
		<section className="lp-banda trilha" aria-labelledby="trilha-titulo">
			<div className="lp-dentro">
				<div className="lp-cabeca-rota">
					<RevelaLinhas texto={TRILHA.kicker} como="p" className="lp-rotulo" />
					<RevelaLinhas texto={TITULO} className="lp-titulo" id="trilha-titulo" atraso={0.1} />
				</div>

				<Mapa movimento={movimento}>
					{CORRETORES.map((corretor, i) => (
						<Marco
							indice={i}
							kicker={`Capítulo ${String(i + 1).padStart(2, '0')}`}
							titulo={corretor.nome}
							lado={i % 2 === 0 ? 'esquerda' : 'direita'}
							key={corretor.slug}
						>
							<Retrato
								foto={corretor.fotoRetrato}
								alt={corretor.fotoAlt}
								foco={corretor.focoRetrato}
								iniciais={corretor.iniciais}
							/>
							<p className="cargo">{corretor.cargo}</p>
							<p className="frase-pessoal">{corretor.frase}</p>
							<p className="historia">{corretor.historia}</p>
							<p className="creci">{corretor.creci}</p>
						</Marco>
					))}

					<Marco
						indice={CORRETORES.length}
						kicker="Onde os caminhos se encontram"
						titulo={MANIFESTO.titulo[0]}
						lado="esquerda"
					>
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
						<p className="historia">{MANIFESTO.apoio}</p>
					</Marco>
				</Mapa>
			</div>
		</section>
	)
}
