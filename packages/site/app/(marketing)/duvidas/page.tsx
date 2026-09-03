import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
	title: 'Dúvidas frequentes — dwimoveisjp',
	description: 'Entrada, prazo, nome negativado, FGTS e custo do atendimento.',
}

/**
 * Em construção. As respostas ficam abertas, sem sanfona: esconder resposta atrás de
 * clique é ruim para o público do handoff.
 */
export default function Duvidas() {
	return (
		<main className="shell py-16">
			<Link href="/" className="text-apoio font-semibold text-green-dark">
				← Voltar
			</Link>
			<h1 className="mt-6 text-[var(--text-titulo)]">Dúvidas frequentes</h1>
			<p className="mt-3 max-w-[54ch] text-ink-soft">Esta página está em construção.</p>
		</main>
	)
}
