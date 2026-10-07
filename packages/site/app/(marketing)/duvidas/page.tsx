import type { Metadata } from 'next'
import { CapaDuvidas, FechoDuvidas, Perguntas } from '@/components/duvidas/Duvidas'
import { Barra } from '@/components/hero/Barra'

export const metadata: Metadata = {
	title: 'Dúvidas frequentes sobre seu imóvel — DW Imóveis JP',
	description:
		'Tire dúvidas sobre entrada, FGTS, renda, documentos e análise para comprar seu imóvel em João Pessoa.',
	alternates: { canonical: '/duvidas' },
}

/**
 * Server Component puro: o FAQ não tem estado e o CTA é um link comum.
 *
 * Mesma linguagem da home e das outras rotas (pen L05): capa de foto em tela cheia, perguntas
 * numeradas sem caixa, fecho navy.
 */
export default function Duvidas() {
	return (
		<main className="lp lp-interna">
			<div className="lp-barra">
				<Barra tom="escuro" />
			</div>
			<CapaDuvidas />
			<Perguntas />
			<FechoDuvidas />
		</main>
	)
}
