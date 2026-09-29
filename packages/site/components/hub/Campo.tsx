import type { LucideIcon } from 'lucide-react'
import { type InputHTMLAttributes, useId } from 'react'

export interface CampoProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
	rotulo: string
	icone: LucideIcon
	ajuda?: string
	/**
	 * O que está errado no valor. Toma o lugar da ajuda e pinta o campo de `$danger` (A14.1 e
	 * A14.2): contorno, ícone e texto de ajuda.
	 */
	erro?: string
}

/**
 * C · Campo (TVu4U): rótulo, caixa de 52 com ícone e valor, ajuda opcional. Desabilitado, a caixa
 * vai para `$bg` e o conteúdo para `$text-muted` (A14.4 · criando cliente).
 */
export function Campo({ rotulo, icone: Icone, ajuda, erro, ...input }: CampoProps) {
	const id = useId()
	const texto = erro ?? ajuda
	return (
		<div className="dwhub-campo" data-erro={erro ? true : undefined}>
			<label htmlFor={id}>{rotulo}</label>
			<div className="dwhub-campo-caixa" data-slot="campo">
				<Icone size={18} />
				<input
					id={id}
					aria-invalid={erro ? true : undefined}
					aria-describedby={texto ? `${id}-texto` : undefined}
					{...input}
				/>
			</div>
			{texto ? (
				// o leitor de tela lê o erro (ou a ajuda) junto com o campo
				<p className="dwhub-campo-ajuda" id={`${id}-texto`}>
					{texto}
				</p>
			) : null}
		</div>
	)
}
