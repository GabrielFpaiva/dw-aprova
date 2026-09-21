import { Check } from 'lucide-react'

export interface PassoLinhaDoTempo {
	titulo: string
	/** "12/08 · Reserva do Vale · T2 · 704"; passo que não chegou mostra "—". */
	detalhe: string
	estado: 'feito' | 'atual' | 'futuro'
}

/** A jornada única em linha do tempo (A04 · Etapas, I3V4Ll). */
export function LinhaDoTempo({ passos }: { passos: PassoLinhaDoTempo[] }) {
	return (
		<ol className="dwhub-linha-tempo">
			{passos.map((passo, i) => (
				<li key={passo.titulo} className="dwhub-passo" data-estado={passo.estado}>
					<span className="dwhub-passo-trilho">
						<span className="dwhub-passo-marcador">
							{passo.estado === 'feito' ? <Check size={9} strokeWidth={3} /> : null}
						</span>
						{i < passos.length - 1 ? <span className="dwhub-passo-linha" /> : null}
					</span>
					<span className="dwhub-passo-copy">
						<strong>{passo.titulo}</strong>
						<span>{passo.detalhe}</span>
					</span>
				</li>
			))}
		</ol>
	)
}
