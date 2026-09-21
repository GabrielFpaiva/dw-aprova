import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type VarianteBotao = 'primario' | 'secundario' | 'recusar' | 'aprovar'

export interface BotaoProps {
	variante: VarianteBotao
	icone?: LucideIcon
	aoClicar?: () => void
	desabilitado?: boolean
	children: ReactNode
}

/** C · Botão (fsoOG), C · Botão secundário (D17x6v) e o par Recusar/Aprovar do A01. */
export function Botao({ variante, icone: Icone, aoClicar, desabilitado, children }: BotaoProps) {
	return (
		<button
			type="button"
			className="dwhub-botao"
			data-slot="botao"
			data-variante={variante}
			onClick={aoClicar}
			disabled={desabilitado}
		>
			{Icone ? <Icone size={18} /> : null}
			{children}
		</button>
	)
}
