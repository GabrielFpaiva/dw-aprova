import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
	title: 'Colaboradores — dwimoveisjp',
	description: 'A equipe da DW Imóveis JP e as construtoras parceiras em João Pessoa.',
}

/**
 * Em construção. Conteúdo definido: Diego, Will e as principais construtoras afiliadas.
 * Nomes completos, fotos e cargos são pendência da DW — ver docs/pendencias-dw-landing.md.
 */
export default function Colaboradores() {
	return (
		<main className="shell py-16">
			<Link href="/" className="text-apoio font-semibold text-green-dark">
				← Voltar
			</Link>
			<h1 className="mt-6 text-[var(--text-titulo)]">Colaboradores</h1>
			<p className="mt-3 max-w-[54ch] text-ink-soft">
				Esta página vai apresentar a equipe da DW Imóveis JP e as construtoras parceiras. Está em construção
				enquanto reunimos fotos e informações de cada pessoa.
			</p>
		</main>
	)
}
