export type TomSelo = 'green' | 'warn' | 'danger' | 'info' | 'neutro'

/** C · Selo (uOouB). */
export function Selo({ tom, children }: { tom: TomSelo; children: string }) {
	return (
		<span className="dwhub-selo" data-tom={tom}>
			{children}
		</span>
	)
}
