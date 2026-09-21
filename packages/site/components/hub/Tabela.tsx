import type { CSSProperties, ReactNode } from 'react'

export interface Coluna {
	rotulo: string
	/** Largura fixa do pen; sem ela a coluna ocupa o que sobra (fill_container). */
	largura?: number
	alinhar?: 'right'
	/** A coluna do nome: texto primário em negrito. */
	destaque?: boolean
}

export interface TabelaProps {
	colunas: Coluna[]
	linhas: { id: string; celulas: ReactNode[] }[]
	/** Padding vertical da linha, como está no nó: 13 (A02) ou 12 (A03). */
	respiro?: 12 | 13
}

/** Tabela do Hub: faixa de colunas em $bg e linhas com divisória (A02 · Corpo, KWGJ8). */
export function Tabela({ colunas, linhas, respiro = 13 }: TabelaProps) {
	const estilo = (coluna: Coluna) =>
		coluna.largura === undefined ? { flex: 1, minWidth: 0 } : { width: coluna.largura, flexShrink: 0 }
	return (
		<div
			className="dwhub-tabela"
			role="table"
			style={{ '--tabela-respiro': `${respiro}px` } as CSSProperties}
		>
			<div className="dwhub-tabela-colunas" role="row">
				{colunas.map(coluna => (
					<span
						key={coluna.rotulo}
						role="columnheader"
						style={{ ...estilo(coluna), textAlign: coluna.alinhar }}
					>
						{coluna.rotulo}
					</span>
				))}
			</div>
			{linhas.map(linha => (
				<div key={linha.id} className="dwhub-tabela-linha" role="row">
					{linha.celulas.map((celula, i) => {
						const coluna = colunas[i] as Coluna
						return (
							<span
								key={coluna.rotulo}
								role="cell"
								data-destaque={coluna.destaque || undefined}
								style={{ ...estilo(coluna), textAlign: coluna.alinhar }}
							>
								{celula}
							</span>
						)
					})}
				</div>
			))}
		</div>
	)
}
