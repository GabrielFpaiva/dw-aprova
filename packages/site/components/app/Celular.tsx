import Image from 'next/image'
import type { TelaDoApp } from '@/lib/app'

/**
 * Uma tela do app dentro de um celular desenhado em CSS (`styles/app.css`). A largura vem de quem usa (`className`);
 * a altura segue a proporção da tela (390×844).
 */
export function Celular({
	tela,
	className,
	sizes,
	logo = false,
}: {
	tela: TelaDoApp
	className?: string
	sizes: string
	/** Na primeira tela: baixa já, mas sem passar à frente da foto de capa (que é a de prioridade alta). */
	logo?: boolean
}) {
	return (
		<div className={className ? `celular ${className}` : 'celular'}>
			<div className="celular-tela">
				<Image src={tela.src} alt={tela.alt} fill sizes={sizes} loading={logo ? 'eager' : 'lazy'} />
			</div>
		</div>
	)
}
