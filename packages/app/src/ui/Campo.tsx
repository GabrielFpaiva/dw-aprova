import { type InputHTMLAttributes, useId } from 'react'
import { LinhaDeErro } from './LinhaDeErro'

type Props = InputHTMLAttributes<HTMLInputElement> & { rotulo: string; erro?: string }

/**
 * `C2 · Campo` (`O7k1C`): rótulo 15/600, caixa de 60 em `surface-warm` com raio 14. No erro (`04 · CPF — erro`,
 * `Jojj8`), a borda de 2 em `warn-text` e a linha de erro abaixo.
 */
export function Campo({ rotulo, erro, className = '', ...resto }: Props) {
	const id = useId()
	const idDoErro = `${id}-erro`
	return (
		<div className="flex w-full flex-col gap-2">
			<label htmlFor={id} className="font-semibold text-ink-soft text-nota leading-natural">
				{rotulo}
			</label>
			<input
				id={id}
				aria-invalid={erro ? true : undefined}
				aria-describedby={erro ? idDoErro : undefined}
				className={`h-15 w-full rounded-campo bg-surface-warm px-4 text-campo text-ink outline-none placeholder:text-ink-mute focus:border-2 focus:border-navy ${erro ? 'border-2 border-warn-text' : ''} ${className}`}
				{...resto}
			/>
			{/* 16 abaixo da caixa, como a linha "Erro" da `Jojj8` (8 do gap e 8 aqui) */}
			{erro && (
				<div className="pt-2">
					<LinhaDeErro id={idDoErro}>{erro}</LinhaDeErro>
				</div>
			)}
		</div>
	)
}
