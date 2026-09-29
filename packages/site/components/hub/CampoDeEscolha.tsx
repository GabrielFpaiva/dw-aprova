import type { LucideIcon } from 'lucide-react'
import { type SelectHTMLAttributes, useId } from 'react'

export interface CampoDeEscolhaProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
	rotulo: string
	icone: LucideIcon
	ajuda?: string
	opcoes: { valor: string; rotulo: string }[]
	/** O texto da primeira opção, sem valor, enquanto ninguém escolheu. */
	vazio?: string
	/** O que está errado, como no `Campo`: toma o lugar da ajuda e pinta de `$danger`. */
	erro?: string
}

/**
 * C · Campo (TVu4U) quando o valor é uma escolha — o "Corretor responsável" do A14. Mesma caixa do
 * `Campo`, com um `<select>` no lugar do `<input>`.
 */
export function CampoDeEscolha({
	rotulo,
	icone: Icone,
	ajuda,
	opcoes,
	vazio,
	erro,
	...select
}: CampoDeEscolhaProps) {
	const id = useId()
	const texto = erro ?? ajuda
	return (
		<div className="dwhub-campo" data-erro={erro ? true : undefined}>
			<label htmlFor={id}>{rotulo}</label>
			<div className="dwhub-campo-caixa" data-slot="campo">
				<Icone size={18} />
				<select
					id={id}
					aria-invalid={erro ? true : undefined}
					aria-describedby={texto ? `${id}-texto` : undefined}
					{...select}
				>
					{vazio ? <option value="">{vazio}</option> : null}
					{opcoes.map(o => (
						<option key={o.valor} value={o.valor}>
							{o.rotulo}
						</option>
					))}
				</select>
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
