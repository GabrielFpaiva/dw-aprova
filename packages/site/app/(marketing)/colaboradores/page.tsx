import type { Metadata } from 'next'
import { Perfis } from '@/components/colaboradores/Perfis'
import { Trilha } from '@/components/colaboradores/Trilha'
import { Barra } from '@/components/hero/Barra'
import { ABERTURA_COLABORADORES, MIDIA_COLABORADORES } from '@/lib/corretores'

export const metadata: Metadata = {
	title: 'Diego Sitonio e William Honorio — DW Imóveis JP',
	description:
		'Conheça os corretores da DW Imóveis JP e fale com quem vai acompanhar você na conquista do seu imóvel em João Pessoa.',
	alternates: { canonical: '/colaboradores' },
}

/**
 * A página é um mapa: a trilha verde desce ligando os capítulos, e cada corretor é uma
 * parada dela. Mesma gramática de cenas de /como-funciona (capa sangrando, kicker) porque
 * as quatro rotas precisam ler como o mesmo site. O que ela não tem é a faixa navy de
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
		<main className="story-page">
			<div className="story-nav">
				<Barra />
			</div>

			<section className="story-hero colab-hero" aria-labelledby="colaboradores-titulo">
				<div className="story-hero-media" style={{ backgroundImage: `url(${MIDIA_COLABORADORES})` }} />
				<div className="story-hero-scrim" />
				<div className="shell story-hero-copy">
					<p className="story-kicker">{ABERTURA_COLABORADORES.kicker}</p>
					<h1 id="colaboradores-titulo">{ABERTURA_COLABORADORES.titulo}</h1>
					<p>{ABERTURA_COLABORADORES.frase}</p>
				</div>
				<a className="story-scroll-hint" href="#trilha-titulo">
					<span className="so-leitor">{ABERTURA_COLABORADORES.convite}</span>
					<span aria-hidden>↓</span>
				</a>
			</section>

			<Trilha />
			<Perfis />
		</main>
	)
}
