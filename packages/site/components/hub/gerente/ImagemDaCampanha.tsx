'use client'

import { Megaphone } from 'lucide-react'
import { useState } from 'react'

/** A miniatura que a Meta manda. O endereço dela vence: sem imagem, ou quando ela falha, entra o ícone. */
export function ImagemDaCampanha({ src }: { src: string | null }) {
	// guarda o endereço que falhou, e não um sim/não: a leitura seguinte traz outro, que é tentado
	const [falhou, setFalhou] = useState<string | null>(null)
	return (
		<span className="dwhub-imagem-da-campanha" aria-hidden="true">
			{src && src !== falhou ? (
				<img
					src={src}
					alt=""
					loading="lazy"
					decoding="async"
					referrerPolicy="no-referrer"
					onError={() => setFalhou(src)}
				/>
			) : (
				<Megaphone size={18} />
			)}
		</span>
	)
}
