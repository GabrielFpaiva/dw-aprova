import type { Metadata } from 'next'
import { Abertura } from '@/components/colaboradores/Abertura'
import { Encontro } from '@/components/colaboradores/Encontro'
import { Fechamento } from '@/components/colaboradores/Fechamento'
import { Perfis } from '@/components/colaboradores/Perfis'
import { Trajetorias } from '@/components/colaboradores/Trajetorias'
import { Barra } from '@/components/hero/Barra'

export const metadata: Metadata = {
	title: 'Diego Sitonio e William Honorio — DW Imóveis JP',
	description:
		'Conheça os corretores da DW Imóveis JP e fale com quem vai acompanhar você na conquista do seu imóvel em João Pessoa.',
	alternates: { canonical: '/colaboradores' },
}

/**
 * A rota só compõe. A ordem do DOM é a da narrativa — Diego, William, encontro, contatos —
 * qualquer que seja a composição visual, porque é ela que o leitor de tela percorre.
 *
 * Sem movimento nenhum ainda: este arquivo é o estado que sobrevive sem JavaScript, e é ele
 * que continua valendo quando alguém pede menos movimento.
 */
export default function Colaboradores() {
	return (
		<>
			<Barra tema="escuro" />
			<main className="colaboradores">
				<Abertura />
				<Trajetorias />
				<Encontro />
				<Perfis />
				<Fechamento />
			</main>
		</>
	)
}
