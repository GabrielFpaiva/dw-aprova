import { BatteryFull, Signal, Wifi } from 'lucide-react'

/**
 * A `C2 · Status Bar` do pen (`lvr9N`: 390 × 62, "9:41" em 16/600, sinal, Wi-Fi e bateria de 20 com 6 entre eles).
 * Só nas stories: no aparelho quem desenha é o sistema, e o app reserva o espaço com `.topo-seguro`.
 */
export function BarraDeStatusDeMentira() {
	return (
		<div
			className="flex h-15.5 shrink-0 items-center justify-between px-6 text-text-primary"
			aria-hidden="true"
		>
			<span className="font-semibold text-base">9:41</span>
			<span className="flex items-center gap-1.5">
				<Signal size={20} />
				<Wifi size={20} />
				<BatteryFull size={20} />
			</span>
		</div>
	)
}
