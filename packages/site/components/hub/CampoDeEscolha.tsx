import type { LucideIcon } from 'lucide-react'
import { type SelectHTMLAttributes, useId } from 'react'

export interface CampoDeEscolhaProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
	rotulo: string
	icone: LucideIcon
	ajuda?: string
	opcoes: { valor: string; rotulo: string }[]
	/** O texto da primeira opção, sem valor, enquanto ninguém escolheu. */
	vazio?: string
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
	...select
}: CampoDeEscolhaProps) {
	const id = useId()
	return (
		<div className="dwhub-campo">
			<label htmlFor={id}>{rotulo}</label>
			<div className="dwhub-campo-caixa" data-slot="campo">
				<Icone size={18} />
				<select id={id} {...select}>
					{vazio ? <option value="">{vazio}</option> : null}
					{opcoes.map(o => (
						<option key={o.valor} value={o.valor}>
							{o.rotulo}
						</option>
					))}
				</select>
			</div>
			{ajuda ? <p className="dwhub-campo-ajuda">{ajuda}</p> : null}
		</div>
	)
}
