import { ArrowLeft } from 'lucide-react'

/** `C2 · App Bar` (`Z3qyw`): 390 × 56, a seta de voltar de 20 a 20 da borda, e o rótulo de onde se volta, se houver. */
export function BarraDeApp({ voltar, rotulo }: { voltar: () => void; rotulo?: string }) {
	return (
		<div className="flex h-14 shrink-0 items-center gap-3.5 px-5">
			<button type="button" onClick={voltar} aria-label="Voltar" className="-m-2 p-2 text-ink">
				<ArrowLeft size={20} aria-hidden="true" />
			</button>
			{rotulo && <span className="font-semibold text-ink-soft text-nota leading-natural">{rotulo}</span>}
		</div>
	)
}
