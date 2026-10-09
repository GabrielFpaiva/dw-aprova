'use client'

import { type CSSProperties, Fragment, useLayoutEffect, useRef } from 'react'
import type { DoisTons } from '@/lib/home'
import { useRevelar } from './useRevelar'

type Parte = { texto: string; className?: string }

/** O texto em partes com a classe de cada uma; o `DoisTons` vira forte + suave. */
export function partesDe(texto: DoisTons | string): Parte[] {
	if (typeof texto === 'string') return [{ texto }]
	return [
		{ texto: texto.forte, className: 'lp-forte' },
		{ texto: texto.suave, className: 'lp-suave' },
	]
}

/** Cada palavra numa máscara; o índice de partida da linha é o da parte (o efeito refina pela quebra real). */
export function palavrasDe(
	partes: Parte[],
): { parte: Parte; palavras: { texto: string; linha: number }[] }[] {
	return partes.map((parte, linha) => ({
		parte,
		palavras: parte.texto
			.split(/\s+/)
			.filter(Boolean)
			.map(texto => ({ texto, linha })),
	}))
}

/**
 * Título que entra linha a linha, cada linha subindo de trás de uma máscara.
 *
 * Partido em palavras (a quebra de linha depende da largura), e as palavras da mesma linha
 * recebem o mesmo atraso: o efeito mede a quebra real e numera as linhas (`--linha`). O texto
 * inteiro fica num `.so-leitor` e as palavras são `aria-hidden`: leitor de tela e o nome do
 * heading leem a frase, não pedaços.
 *
 * `carga` anima na abertura da página, por CSS e desde a primeira pintura (o hero e as capas);
 * sem ele, anima quando entra na tela. Nos dois casos o estado escondido só existe debaixo da
 * `html.js-motion`: sem ela o texto já está no lugar, sem pulo de layout, porque a máscara tem
 * a mesma caixa da linha.
 */
export function RevelaLinhas({
	texto,
	como: Tag = 'h2',
	className,
	id,
	carga = false,
	atraso = 0,
}: {
	texto: DoisTons | string
	como?: 'h1' | 'h2' | 'h3' | 'p'
	className?: string
	id?: string
	carga?: boolean
	/** segundos antes da primeira linha */
	atraso?: number
}) {
	const ref = useRef<HTMLElement>(null)
	useRevelar(ref)
	const partes = partesDe(texto)
	const blocos = palavrasDe(partes)

	useLayoutEffect(() => {
		const el = ref.current
		// na carga a animação já começou na primeira pintura: mudar o atraso agora a faria pular
		if (!el || carga) return
		const numerar = () => {
			if ('revelado' in el.dataset) return
			let linha = -1
			let topo = Number.NEGATIVE_INFINITY
			for (const mascara of el.querySelectorAll<HTMLElement>('.mv-mascara')) {
				if (mascara.offsetTop > topo + 1) {
					linha++
					topo = mascara.offsetTop
				}
				mascara.style.setProperty('--linha', String(linha))
			}
		}
		numerar()
		const vigia = new ResizeObserver(numerar)
		vigia.observe(el)
		return () => vigia.disconnect()
	}, [carga])

	return (
		<Tag
			ref={ref as never}
			className={className}
			id={id}
			data-mv={carga ? 'linhas-carga' : 'linhas'}
			style={{ '--mv-atraso': `${atraso}s` } as CSSProperties}
		>
			<span className="so-leitor">{partes.map(p => p.texto).join(' ')}</span>
			{blocos.map(({ parte, palavras }, k) => (
				<Fragment key={parte.texto}>
					{k > 0 && ' '}
					<span className={parte.className} aria-hidden="true">
						{palavras.map((p, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a frase é fixa e a mesma palavra pode repetir; a posição é a identidade
							<Fragment key={`${p.texto}-${i}`}>
								{i > 0 && ' '}
								<span className="mv-mascara" style={{ '--linha': p.linha } as CSSProperties}>
									<span className="mv-palavra">{p.texto}</span>
								</span>
							</Fragment>
						))}
					</span>
				</Fragment>
			))}
		</Tag>
	)
}
