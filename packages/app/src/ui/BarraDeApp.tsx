import { ArrowLeft } from '@phosphor-icons/react'

/**
 * `C2 · App Bar` (`Z3qyw`): 390 × 56, a seta de voltar de 20 a 20 da borda e, a 14 dela, o passo ("Etapa 1 de 3",
 * 15/600 `ink-soft`) quando a tela tem um.
 */
export function BarraDeApp({ voltar, passo }: { voltar: () => void; passo?: string }) {
	return (
		<div className="flex h-14 shrink-0 items-center gap-3.5 px-5">
			<button type="button" onClick={voltar} aria-label="Voltar" className="toque-44 -m-2 p-2 text-ink">
				<ArrowLeft weight="bold" size={20} aria-hidden="true" />
			</button>
			{passo && <p className="font-semibold text-ink-soft text-nota leading-natural">{passo}</p>}
		</div>
	)
}
