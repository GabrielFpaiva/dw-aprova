import type { Metadata } from 'next'
import { PaginaSimples } from '@/components/PaginaSimples'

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
		<PaginaSimples
			titulo="Quem atende você"
			convite="Prefere falar antes de conhecer a equipe? Um corretor responde agora."
		>
			<p>
				Esta página vai apresentar a equipe da DW Imóveis JP e as construtoras com quem trabalhamos em João
				Pessoa.
			</p>
			<p>Ainda estamos reunindo as fotos e as informações de cada pessoa.</p>
		</PaginaSimples>
	)
}
