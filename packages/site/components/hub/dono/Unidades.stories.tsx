import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_DONO } from './navbar'
import { Unidades } from './Unidades'

const meta: Meta<typeof Unidades> = {
	title: 'Hub/Admin/A10 Unidades',
	component: Unidades,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Unidades> = {
	parameters: { fidelity: { pen: 'E7L41C', kind: 'screens' } },
	args: {
		aoNovaUnidade: () => {},
		iniciais: 'GF',
		empreendimento: {
			nome: 'Reserva do Vale',
			dados: '96 unidades · 40 disponíveis · 18 em negociação · 7 reservadas · 30 vendidas · 1 bloqueada',
			publicado: true,
		},
		contagem: { TODAS: 96, DISPONIVEL: 40, EM_NEGOCIACAO: 18, RESERVADA: 7, VENDIDA: 30, BLOQUEADA: 1 },
		abaAtiva: 'TODAS',
		unidades: [
			{
				id: '1',
				nome: 'T2 · 704',
				andar: '7º',
				quartos: 3,
				metragem: '78 m²',
				valor: 'R$ 342.000',
				estado: 'EM_NEGOCIACAO',
				acao: 'BLOQUEAR',
			},
			{
				id: '2',
				nome: 'T2 · 411',
				andar: '4º',
				quartos: 3,
				metragem: '76 m²',
				valor: 'R$ 334.000',
				estado: 'EM_NEGOCIACAO',
				acao: 'BLOQUEAR',
			},
			{
				id: '3',
				nome: 'T3 · 1201',
				andar: '12º',
				quartos: 4,
				metragem: '104 m²',
				valor: 'R$ 415.000',
				estado: 'BLOQUEADA',
				acao: 'LIBERAR',
			},
			{
				id: '4',
				nome: 'T1 · 205',
				andar: '2º',
				quartos: 2,
				metragem: '58 m²',
				valor: 'R$ 268.000',
				estado: 'DISPONIVEL',
				acao: 'BLOQUEAR',
			},
			{
				id: '5',
				nome: 'T1 · 806',
				andar: '8º',
				quartos: 2,
				metragem: '61 m²',
				valor: 'R$ 281.000',
				estado: 'RESERVADA',
				acao: 'BLOQUEAR',
			},
			{
				id: '6',
				nome: 'T3 · 902',
				andar: '9º',
				quartos: 4,
				metragem: '101 m²',
				valor: 'R$ 408.000',
				estado: 'VENDIDA',
				acao: null,
			},
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => <EstadoDaTela forma={ESQUELETO_DA_TELA.A10} navbar={{ ...NAVBAR_DO_DONO, iniciais: 'GP' }} />,
}
