import { Check } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

/**
 * A caixa de marcar do pen (26 × 26, raio 7, borda 2 `ink`) com o texto ao lado, a 13: o aceite da 03 (`oG4QT`,
 * marcada em `ink`) e o do rosto da 04A (`wuuc0`, marcada em `green-dark`). O campo de verdade cobre a caixa
 * desenhada: tocável e clicável, e o leitor de tela o anuncia pelo texto do `label`.
 */
export function CaixaDeMarcar({
	marcado,
	aoMarcar,
	corMarcada = 'ink',
	className = '',
	children,
}: {
	marcado: boolean
	aoMarcar: (marcado: boolean) => void
	corMarcada?: 'ink' | 'green-dark'
	className?: string
	children: ReactNode
}) {
	const marcada = corMarcada === 'ink' ? 'border-ink bg-ink' : 'border-green-dark bg-green-dark'
	return (
		<label className={`flex gap-3.25 ${className}`}>
			<span className="relative size-6.5 shrink-0">
				<input
					type="checkbox"
					checked={marcado}
					onChange={e => aoMarcar(e.target.checked)}
					className="peer absolute inset-0 size-full cursor-pointer opacity-0"
				/>
				<span
					aria-hidden="true"
					className={`flex size-full items-center justify-center rounded-marca border-2 text-surface peer-focus-visible:outline-2 peer-focus-visible:outline-navy ${marcado ? marcada : 'border-ink bg-bg-warm'}`}
				>
					{marcado && <Check weight="bold" size={18} />}
				</span>
			</span>
			<span className="text-apoio text-ink">{children}</span>
		</label>
	)
}
