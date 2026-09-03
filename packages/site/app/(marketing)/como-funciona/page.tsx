import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
	title: 'Como funciona — dwimoveisjp',
	description: 'Do CPF à chave: os três passos para sair do aluguel com o Minha Casa Minha Vida.',
}

/** Em construção. O conteúdo dos três passos está redigido na spec da landing. */
export default function ComoFunciona() {
	return (
		<main className="shell py-16">
			<Link href="/" className="text-apoio font-semibold text-green-dark">
				← Voltar
			</Link>
			<h1 className="mt-6 text-[var(--text-titulo)]">Como funciona</h1>
			<p className="mt-3 max-w-[54ch] text-ink-soft">
				Três passos, e o corretor faz junto. Esta página está em construção.
			</p>
		</main>
	)
}
