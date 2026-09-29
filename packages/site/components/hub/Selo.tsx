import { useVezDaTroca } from './EntraAoTrocar'

export type TomSelo = 'green' | 'warn' | 'danger' | 'info' | 'info-neutro' | 'neutro'

/**
 * C · Selo (uOouB). Quando a situação troca com a tela aberta (em revisão → aprovado, pela ação ou
 * pela releitura), o selo novo entra com um leve zoom (`data-trocou`, bloco "Animações" do
 * `catalogo.css`); na montagem e na releitura que traz o mesmo selo, nada anima.
 */
export function Selo({ tom, children }: { tom: TomSelo; children: string }) {
	const vez = useVezDaTroca(`${tom} ${children}`)
	return (
		<span key={vez} className="dwhub-selo" data-tom={tom} data-trocou={vez > 0 || undefined}>
			{children}
		</span>
	)
}
