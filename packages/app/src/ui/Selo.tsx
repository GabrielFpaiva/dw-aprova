import type { Icon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

const TOM = {
	sucesso: 'bg-green-soft text-green-dark',
	atencao: 'bg-warn-soft text-warn-text',
} as const

/** `C2 · Selo` (`KQVkp`): a pílula com o ícone de 17 e o texto 14/700, a 7 um do outro. */
export function Selo({
	icone: Icone,
	tom,
	children,
}: {
	icone: Icon
	tom: keyof typeof TOM
	children: ReactNode
}) {
	return (
		<span className={`inline-flex items-center gap-1.75 rounded-full px-3 py-1.75 ${TOM[tom]}`}>
			<Icone size={17} weight="fill" aria-hidden="true" />
			<span className="font-bold text-legenda leading-natural">{children}</span>
		</span>
	)
}
