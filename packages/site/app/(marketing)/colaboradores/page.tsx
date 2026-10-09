import type { Metadata } from 'next'
import { CapaColaboradores } from '@/components/colaboradores/CapaColaboradores'
import { Perfis } from '@/components/colaboradores/Perfis'
import { Trilha } from '@/components/colaboradores/Trilha'
import { Barra } from '@/components/hero/Barra'

export const metadata: Metadata = {
	title: 'Diego Sitonio e William Honorio — DW Imóveis JP',
	description:
		'Conheça os corretores da DW Imóveis JP e fale com quem vai acompanhar você na conquista do seu imóvel em João Pessoa.',
	alternates: { canonical: '/colaboradores' },
}

/**
 * A página é um mapa: a trilha desce ligando os capítulos, e cada corretor é uma parada
 * dela. Mesma linguagem da home e das outras rotas (pen L04: capa de foto em tela cheia,
 * títulos em dois tons, faixa bege) porque as quatro rotas precisam ler como o mesmo site. O que ela não tem é a faixa navy de
 * fecho: aqui os dois CTAs já são o corpo da seção `Perfis`, e repeti-los logo abaixo
 * dizia a mesma coisa duas vezes.
 *
 * A ordem do DOM é a da narrativa (Diego, William, encontro, contatos) qualquer que seja a
 * composição visual, porque é ela que o leitor de tela percorre. O componente `Mapa` é
 * enfeite por cima desta árvore: sem JavaScript a trilha nasce inteira e todos os marcos
 * acesos.
 */
export default function Colaboradores() {
	return (
		<main className="lp lp-interna">
			<div className="lp-barra">
				<Barra tom="escuro" />
			</div>
			<CapaColaboradores />

			<Trilha />
			<Perfis />
		</main>
	)
}
