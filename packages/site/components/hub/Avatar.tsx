import { texto } from '@/lib/hub/escala'

/** C · Avatar (F5Pu5), nos tamanhos em que o pen o instancia. */
const TAMANHO = {
	// o cartão da esteira (130.1), fora do pen
	30: { raio: 15, fonte: 12 },
	34: { raio: 17, fonte: 13 },
	36: { raio: 18, fonte: 13 },
	48: { raio: 21, fonte: 15 },
	56: { raio: 28, fonte: 19 },
} as const

export function Avatar({ iniciais, tamanho = 48 }: { iniciais: string; tamanho?: keyof typeof TAMANHO }) {
	const { raio, fonte } = TAMANHO[tamanho]
	return (
		<span
			className="dwhub-avatar"
			style={{ width: tamanho, height: tamanho, borderRadius: raio, fontSize: texto(fonte) }}
		>
			{iniciais}
		</span>
	)
}
