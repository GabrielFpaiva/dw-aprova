import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { NovaNegociacao, type NovaNegociacaoProps } from './NovaNegociacao'

const meta: Meta<typeof NovaNegociacao> = {
	title: 'Hub/Corretor/B07 Iniciar negociação',
	component: NovaNegociacao,
	parameters: { layout: 'fullscreen' },
}
export default meta

const ESCOLHA: NovaNegociacaoProps = {
	iniciais: 'MS',
	cliente: 'Thiago Souza',
	escolhido: '1',
	opcoes: [
		{
			interesseId: '1',
			unidade: 'Reserva do Vale · T2 · 411',
			detalhe: '4º andar · 3 quartos · 76 m² · R$ 334.000',
			disponivel: true,
			motivo: null,
		},
		{
			interesseId: '2',
			unidade: 'Reserva do Vale · T2 · 704',
			detalhe: '7º andar · 3 quartos · 78 m² · R$ 342.000',
			disponivel: false,
			motivo: 'Em negociação com outro cliente',
		},
		{
			interesseId: '3',
			unidade: 'Vista Norte · T1 · 610',
			detalhe: '5º andar · 2 quartos · 62 m² · R$ 296.000',
			disponivel: true,
			motivo: null,
		},
	],
}

export const Padrao: StoryObj<typeof NovaNegociacao> = {
	parameters: { fidelity: { pen: 'rvS1t', kind: 'screens' } },
	args: ESCOLHA,
}

/** B12 · outro corretor bloqueou a unidade antes da confirmação. */
export const UnidadeTomada: StoryObj<typeof NovaNegociacao> = {
	parameters: { fidelity: { pen: 'AUSgi', kind: 'screens' } },
	args: {
		...ESCOLHA,
		tomada: {
			unidade: 'Reserva do Vale · T2 · 411',
			explicacao:
				'Diego Barros iniciou uma negociação nessa unidade há poucos segundos, antes de você confirmar. A unidade saiu do estoque e nada foi registrado para o Thiago Souza.',
			quemFicou: {
				iniciais: 'DB',
				nome: 'Diego Barros',
				quando: 'Bloqueou às 09:52:14 · você confirmou às 09:52:17',
			},
			alternativas: [
				{
					interesseId: '2',
					unidade: 'Reserva do Vale · T2 · 704',
					detalhe: '7º andar · 3 quartos · 78 m² · R$ 342.000',
				},
				{
					interesseId: '4',
					unidade: 'Reserva do Vale · T2 · 811',
					detalhe: '8º andar · 3 quartos · 76 m² · R$ 338.000',
				},
			],
		},
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B07} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}
