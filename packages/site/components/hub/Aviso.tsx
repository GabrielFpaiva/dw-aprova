import { TriangleAlert } from 'lucide-react'

/** Caixa de aviso tonal (A06 · Aviso, l5O52k). */
export function Aviso({ children }: { children: string }) {
	return (
		<p className="dwhub-aviso" role="note">
			<TriangleAlert size={18} />
			<span>{children}</span>
		</p>
	)
}
