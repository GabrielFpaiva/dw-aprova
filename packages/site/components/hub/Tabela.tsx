import type { CSSProperties, ReactNode } from 'react'
import { espaco } from '@/lib/hub/escala'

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
	/** Padding vertical da linha, como está no nó: 13 (A02), 12 (A03) ou 10 (A11). */
	respiro?: 10 | 12 | 13
}

/** Tabela do Hub: faixa de colunas em $bg e linhas com divisória (A02 · Corpo, KWGJ8). */
export function Tabela({ colunas, linhas, respiro = 13 }: TabelaProps) {
	const estilo = (coluna: Coluna) =>
		coluna.largura === undefined ? { flex: 1, minWidth: 0 } : { width: coluna.largura, flexShrink: 0 }
	return (
		<table className="dwhub-tabela" style={{ '--tabela-respiro': espaco(respiro) } as CSSProperties}>
			<thead>
				<tr className="dwhub-tabela-colunas">
					{colunas.map(coluna => (
						<th key={coluna.rotulo} style={{ ...estilo(coluna), textAlign: coluna.alinhar ?? 'left' }}>
							{coluna.rotulo}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{linhas.map(linha => (
					<tr key={linha.id} className="dwhub-tabela-linha">
						{linha.celulas.map((celula, i) => {
							const coluna = colunas[i] as Coluna
							return (
								<td
									key={coluna.rotulo}
									data-destaque={coluna.destaque || undefined}
									style={{ ...estilo(coluna), textAlign: coluna.alinhar }}
								>
									{celula}
								</td>
							)
						})}
					</tr>
				))}
			</tbody>
		</table>
	)
}
