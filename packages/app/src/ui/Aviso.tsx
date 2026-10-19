import { Info, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * `C2 · Aviso` (`J5DP1Q`) no tom de atenção: `warn-soft`, ícone `info` de 22 e texto 16/600 em `warn-text`. É o aviso
 * da sessão que terminou (01), dos termos que mudaram (03) e da identidade em breve (13, com o `shield-check` do pen).
 */
export function Aviso({ children, icone: Icone = Info }: { children: ReactNode; icone?: LucideIcon }) {
	return (
		<div role="status" className="flex w-full gap-3 rounded-campo bg-warn-soft p-4">
			<Icone size={22} aria-hidden="true" className="shrink-0 text-warn-text" />
			<p className="font-semibold text-corpo text-warn-text leading-aviso">{children}</p>
		</div>
	)
}
