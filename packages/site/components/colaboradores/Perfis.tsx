'use client'

import { type PointerEvent, useCallback } from 'react'
import { Retrato } from '@/components/colaboradores/Retrato'
import { IconeZap } from '@/components/hero/icones'
import { CONVITE_COLABORADORES, CORRETORES, conversaCom } from '@/lib/corretores'

/**
 * Escolha com quem conversar.
 *
 * A luz radial que segue o ponteiro é a única coisa aqui que precisa de JavaScript, e ela é
 * enfeite: some inteira no toque, e nenhuma informação depende dela. O guarda é
 * `pointerType === 'mouse'` e não uma media query, porque um aparelho híbrido tem as duas
 * coisas e o que importa é qual delas a pessoa está usando agora.
 *
 * No toque, o primeiro toque no CTA já abre o destino: sem etapa intermediária escondida.
 */
export function Perfis() {
	const aoMover = useCallback((evento: PointerEvent<HTMLElement>) => {
		if (evento.pointerType !== 'mouse') return
		const alvo = evento.currentTarget
		const r = alvo.getBoundingClientRect()
		alvo.style.setProperty('--luz-x', `${((evento.clientX - r.left) / r.width) * 100}%`)
		alvo.style.setProperty('--luz-y', `${((evento.clientY - r.top) / r.height) * 100}%`)
		alvo.dataset.luz = 'acesa'
	}, [])

	const aoSair = useCallback((evento: PointerEvent<HTMLElement>) => {
		delete evento.currentTarget.dataset.luz
	}, [])

	return (
		<section className="story-section perfis" aria-labelledby="perfis-titulo">
			<div className="shell">
				<div className="story-revela">
					<p className="story-kicker">Fale com quem atende</p>
					<h2 id="perfis-titulo">{CONVITE_COLABORADORES.tituloPerfis}</h2>
				</div>

				<div className="perfis-grade">
					{CORRETORES.map(corretor => (
						<article className="perfil" key={corretor.slug} onPointerMove={aoMover} onPointerLeave={aoSair}>
							<Retrato
								foto={corretor.fotoRetrato}
								alt={corretor.fotoAlt}
								foco={corretor.focoRetrato}
								iniciais={corretor.iniciais}
							/>
							<h3>{corretor.nome}</h3>
							<p className="cargo">{corretor.cargo}</p>
							<p className="creci">{corretor.creci}</p>
							<p className="frase-pessoal">{corretor.frase}</p>
							<a
								className="btn btn-cta"
								href={conversaCom(corretor)}
								aria-label={`Falar com ${corretor.primeiroNome} pelo WhatsApp`}
							>
								<IconeZap tamanho={20} />
								Falar com {corretor.primeiroNome}
							</a>
						</article>
					))}
				</div>
			</div>
		</section>
	)
}
