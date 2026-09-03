import Link from 'next/link'
import type { ReactNode } from 'react'
import { Barra } from '@/components/hero/Barra'
import { IconeSeta, IconeZap } from '@/components/hero/icones'
import { WHATSAPP } from '@/lib/conteudo'

/**
 * Moldura das rotas fora da dobra.
 *
 * Existe por um motivo funcional, não estético: as três páginas internas não tinham
 * nenhum caminho de contato. Numa landing cujo único trabalho é fazer a pessoa falar com
 * um corretor, três das quatro rotas terminavam sem saída. O botão do WhatsApp desce
 * junto com a moldura para todas elas.
 */
export function PaginaSimples({
	titulo,
	children,
	convite,
}: {
	titulo: string
	children: ReactNode
	/** o que a pessoa ganha ao chamar o corretor daqui, em uma frase */
	convite: string
}) {
	return (
		<>
			<Barra tema="claro" />
			<main className="shell interna">
				<Link href="/" className="voltar">
					<IconeSeta tamanho={18} lado="esquerda" />
					Voltar
				</Link>

				<article className="folha">
					<h1>{titulo}</h1>
					{children}
				</article>

				<aside className="chamada">
					<p>{convite}</p>
					<a className="btn btn-cta" href={WHATSAPP}>
						<IconeZap tamanho={20} />
						Falar conosco
					</a>
				</aside>
			</main>
		</>
	)
}
