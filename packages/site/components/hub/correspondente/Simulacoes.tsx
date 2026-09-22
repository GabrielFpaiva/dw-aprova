import { Selo } from '../Selo'

export interface SimulacaoNaLista {
	id: string
	/** "20/08/2026" */
	data: string
	/** "Parcela R$ 1.847 · prazo 360 meses" */
	detalhe: string
	/** Só a mais recente vale; as outras ficam como histórico. */
	vigente: boolean
}

/** Simulações do processo, a vigente primeiro (C04 · Simulações anteriores, zyRnF). */
export function Simulacoes({ simulacoes }: { simulacoes: SimulacaoNaLista[] }) {
	if (simulacoes.length === 0) return <p className="dwhub-vazio">Nenhuma simulação cadastrada ainda.</p>
	return (
		<div className="dwhub-lista">
			{simulacoes.map(s => (
				<div key={s.id} className="dwhub-linha-acao" data-respiro="13">
					<span className="dwhub-linha-acao-copy">
						<strong>{s.data}</strong>
						<span>{s.detalhe}</span>
					</span>
					<Selo tom={s.vigente ? 'green' : 'neutro'}>{s.vigente ? 'Vigente' : 'Substituída'}</Selo>
				</div>
			))}
		</div>
	)
}
