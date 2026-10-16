import type { Metadata } from 'next'
import { Barra } from '@/components/hero/Barra'
import { Termos } from '@/components/termos/Termos'

export const metadata: Metadata = {
	title: 'Termos de uso e privacidade do app — DW Imóveis JP',
	description:
		'Que dados o app da DW pede, para que servem, com quem são compartilhados e como pedir a exclusão.',
	alternates: { canonical: '/termos' },
}

/**
 * O texto que a 03 · Consentimento do app linka (task 29, frente 3). Server Component puro.
 *
 * A barra no tom claro (logo e links escuros): a página abre no branco, sem a foto de capa das outras rotas
 * internas, e o tom escuro deixaria logo e links brancos sobre branco.
 */
export default function PaginaDosTermos() {
	return (
		<main className="lp lp-interna">
			<div className="lp-barra">
				<Barra tom="claro" />
			</div>
			<Termos />
		</main>
	)
}
