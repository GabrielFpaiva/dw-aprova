import type { Metadata } from 'next'
import { Barra } from '@/components/hero/Barra'
import { Privacidade } from '@/components/privacidade/Privacidade'

export const metadata: Metadata = {
	title: 'Privacidade no Instagram e no chat do site — DW Imóveis JP',
	description:
		'Que dados a DW Imóveis guarda quando você conversa pelo Direct do Instagram ou pelo chat do site, quem recebe, por quanto tempo e como pedir a exclusão.',
	alternates: { canonical: '/privacidade' },
}

/** A página que a Duda linka na primeira resposta, que a janela do chat linka antes da primeira mensagem, e que a Meta pede no cadastro do app (atendimento, entrega 6). */
export default function PaginaDePrivacidade() {
	return (
		<main className="lp lp-interna">
			<div className="lp-barra">
				<Barra tom="claro" />
			</div>
			<Privacidade />
		</main>
	)
}
