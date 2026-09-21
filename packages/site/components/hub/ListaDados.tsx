/** Pares rótulo → valor com divisória (A04 · Dados, yrRIK). */
export function ListaDados({ dados }: { dados: { rotulo: string; valor: string }[] }) {
	return (
		<dl className="dwhub-lista dwhub-dados">
			{dados.map(dado => (
				<div key={dado.rotulo} className="dwhub-dado">
					<dt>{dado.rotulo}</dt>
					<dd>{dado.valor}</dd>
				</div>
			))}
		</dl>
	)
}
