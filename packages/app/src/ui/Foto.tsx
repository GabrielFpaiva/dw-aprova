import { Image as ImageIcon } from '@phosphor-icons/react'
import { useState } from 'react'

type Props = { src: string | undefined; className: string; carregar?: 'lazy' | 'eager' }

/**
 * A foto de um imóvel, com o bloco `ph-warm` no lugar quando não há foto ou ela não abre (revisar-pr §5, "Imagem que
 * não decodifica"): nunca o quadro em branco. O erro vale para aquela URL, e uma URL nova tenta de novo.
 *
 * O ícone do pen é `#C3BDB1`, cor fora dos tokens (achado contra o pen): aqui vai `ink-mute`.
 */
export function Foto({ src, className, carregar = 'lazy' }: Props) {
	const [quebrada, setQuebrada] = useState<string | null>(null)
	if (!src || quebrada === src)
		return (
			<div className={`flex items-center justify-center bg-ph-warm ${className}`}>
				<ImageIcon size={20} aria-hidden="true" className="text-ink-mute" />
			</div>
		)
	return (
		<img
			src={src}
			alt=""
			loading={carregar}
			decoding="async"
			onError={() => setQuebrada(src)}
			// o fundo `ph-warm` aparece enquanto a foto baixa (a rede do celular é lenta): nunca o quadro em branco
			className={`bg-ph-warm object-cover ${className}`}
		/>
	)
}
