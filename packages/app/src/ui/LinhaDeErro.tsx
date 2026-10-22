import { WarningCircle } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

/** A linha "Erro" da `04.2 · Código — erro` (`aUzdz`) e do campo em erro (`Jojj8`): ícone de 20, 16/600 `warn-text`. */
export function LinhaDeErro({ id, children }: { id?: string; children: ReactNode }) {
	return (
		<p
			id={id}
			role="alert"
			className="flex w-full items-start gap-2 font-semibold text-corpo text-warn-text leading-erro"
		>
			<WarningCircle size={20} aria-hidden="true" className="shrink-0" />
			<span>{children}</span>
		</p>
	)
}
