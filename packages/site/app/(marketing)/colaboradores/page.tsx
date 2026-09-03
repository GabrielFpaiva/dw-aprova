import type { Metadata } from 'next'
import { Abertura } from '@/components/colaboradores/Abertura'
import { Encontro } from '@/components/colaboradores/Encontro'
import { Fechamento } from '@/components/colaboradores/Fechamento'
import { Narrativa } from '@/components/colaboradores/Narrativa'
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
 * A `Narrativa` envolve as quatro primeiras cenas e liga o modo cinematográfico depois de
 * montar. Ela é enfeite por cima desta árvore, nunca o portão dela: sem JavaScript e com
 * movimento reduzido a página é exatamente o que está escrito aqui.
 */
export default function Colaboradores() {
	return (
		// o fundo escuro precisa subir por tras da barra: o tema escuro dela nao pinta fundo
		// nenhum, porque na home ele fica sobre o video
		<div className="colaboradores-fundo">
			<Barra tema="escuro" />
			<main className="colaboradores">
				<Narrativa>
					<Abertura />
					<Trajetorias />
					<Encontro />
				</Narrativa>
				<Perfis />
				<Fechamento />
			</main>
		</div>
	)
}
