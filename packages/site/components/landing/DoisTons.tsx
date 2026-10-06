import type { DoisTons as Texto } from '@/lib/home'

/** A assinatura do FIND: a frase começa forte e termina apagada, numa linha só de leitura. */
export function DoisTons({
	texto,
	como: Tag = 'h2',
	className = 'lp-titulo',
	id,
}: {
	texto: Texto
	como?: 'h1' | 'h2' | 'p'
	className?: string
	id?: string
}) {
	return (
		<Tag className={className} id={id}>
			<span className="lp-forte">{texto.forte}</span> <span className="lp-suave">{texto.suave}</span>
		</Tag>
	)
}
