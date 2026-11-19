import type { Icon, IconWeight } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

/** `C2 · Dica` (`OqVLo`): o ícone de 21 (`green-dark`, ou `navy` nas dicas da 04H) e, a 11, o texto 16 `ink-soft`. */
export function Dica({
	icone: Icone,
	cor = 'green-dark',
	peso,
	children,
}: {
	icone: Icon
	cor?: 'green-dark' | 'navy'
	/** O peso do ícone, quando o pen não usa o `fill` do app (o `crop-bold` da 04B). */
	peso?: IconWeight
	children: ReactNode
}) {
	return (
		<p className="flex gap-2.75 text-corpo text-ink-soft leading-aviso">
			<Icone
				size={21}
				weight={peso}
				aria-hidden="true"
				className={`shrink-0 ${cor === 'navy' ? 'text-navy' : 'text-green-dark'}`}
			/>
			<span>{children}</span>
		</p>
	)
}
