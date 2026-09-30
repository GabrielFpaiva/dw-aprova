import { Check, PenLine } from 'lucide-react'

export interface PassoLinhaDoTempo {
	titulo: string
	/** "12/08 · Reserva do Vale · T2 · 704"; passo que não chegou mostra "—". */
	detalhe: string
	estado: 'feito' | 'atual' | 'futuro'
	/**
	 * Uma etapa personalizada (task 67): a anotação que corretor ou correspondente escreveu entre as
	 * etapas oficiais. Tem marcador e selo próprios, para não ser lida como etapa oficial concluída.
	 */
	anotacao?: boolean
	/** A chave da linha; sem ela, o título. A anotação leva a sua: dois textos iguais são duas linhas. */
	chave?: string
}

/** A jornada única em linha do tempo (A04 · Etapas, I3V4Ll), com as anotações intercaladas. */
export function LinhaDoTempo({ passos }: { passos: PassoLinhaDoTempo[] }) {
	return (
		<ol className="dwhub-linha-tempo">
			{passos.map((passo, i) => (
				<li
					key={passo.chave ?? passo.titulo}
					className="dwhub-passo"
					data-estado={passo.estado}
					data-anotacao={passo.anotacao || undefined}
				>
					<span className="dwhub-passo-trilho">
						<span className="dwhub-passo-marcador">
							{passo.anotacao ? (
								<PenLine size={9} strokeWidth={3} aria-hidden />
							) : passo.estado === 'feito' ? (
								<Check size={9} strokeWidth={3} />
							) : null}
						</span>
						{i < passos.length - 1 ? <span className="dwhub-passo-linha" /> : null}
					</span>
					<span className="dwhub-passo-copy">
						{passo.anotacao ? (
							<strong>
								<span className="dwhub-passo-selo">Anotação</span> {passo.titulo}
							</strong>
						) : (
							<strong>{passo.titulo}</strong>
						)}
						<span>{passo.detalhe}</span>
					</span>
				</li>
			))}
		</ol>
	)
}
