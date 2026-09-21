import type { CSSProperties } from 'react'

/** Pares rótulo → valor com divisória (A04 · Dados, yrRIK; A08 · Valores, NwaqO). */
export function ListaDados({
	dados,
	respiro = 11,
}: {
	dados: { rotulo: string; valor: string }[]
	respiro?: 8 | 11
}) {
	return (
		<dl className="dwhub-lista dwhub-dados" style={{ '--dado-respiro': `${respiro}px` } as CSSProperties}>
			{dados.map(dado => (
				<div key={dado.rotulo} className="dwhub-dado">
					<dt>{dado.rotulo}</dt>
					<dd>{dado.valor}</dd>
				</div>
			))}
		</dl>
	)
}
