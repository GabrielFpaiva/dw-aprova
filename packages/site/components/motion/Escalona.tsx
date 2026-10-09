'use client'

import { type HTMLAttributes, type ReactNode, useLayoutEffect, useRef } from 'react'
import { useRevelar } from './useRevelar'

/**
 * Os filhos entram em cascata, subindo um pouco, quando o bloco entra na tela. Cada filho ganha
 * `--i` (a ordem dele), que o CSS usa no atraso e que quem estiliza o filho pode reusar (o recorte
 * da foto do card de imóvel, por exemplo). O estado escondido só existe debaixo da `html.js-motion`.
 */
export function Escalona({
	como: Tag = 'div',
	className,
	children,
	...resto
}: {
	como?: 'div' | 'ul' | 'ol'
	className?: string
	children: ReactNode
} & Omit<HTMLAttributes<HTMLElement>, 'className' | 'children'>) {
	const ref = useRef<HTMLElement>(null)
	useRevelar(ref)
	useLayoutEffect(() => {
		const el = ref.current
		if (!el) return
		;[...el.children].forEach((filho, i) => {
			;(filho as HTMLElement).style.setProperty('--i', String(i))
		})
	})
	return (
		<Tag {...resto} ref={ref as never} className={className} data-mv="escalona">
			{children}
		</Tag>
	)
}
