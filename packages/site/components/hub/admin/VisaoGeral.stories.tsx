import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { VisaoGeralAdmin } from './VisaoGeral'

const meta: Meta<typeof VisaoGeralAdmin> = {
	title: 'Hub/Admin/A01 Visão geral',
	component: VisaoGeralAdmin,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof VisaoGeralAdmin> = {
	parameters: { fidelity: { pen: 'MiSwS', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		periodo: 'Setembro de 2026',
		negociacoesAtivas: { valor: 87, detalhe: '12 iniciadas na semana' },
		vendasNoMes: { valor: 19, detalhe: 'Meta: 24' },
		detalheDecisoes: 'A mais antiga há 2 dias',
		decisoes: [
			{
				id: '1',
				tipo: 'troca',
				detalhe: 'Carlos Henrique Lima · de Vista Norte T1 · 302 para T1 · 610',
				pedidoPor: 'Marina Souza',
				quando: 'há 3 h',
			},
			{
				id: '2',
				tipo: 'cancelamento',
				detalhe: 'Priscila Andrade · cliente perdeu a renda comprovada',
				pedidoPor: 'Marina Souza',
				quando: 'há 1 d',
			},
			{
				id: '3',
				tipo: 'troca',
				detalhe: 'Thiago Souza · de Reserva do Vale T2 · 411 para T3 · 1201',
				pedidoPor: 'Diego Barros',
				quando: 'há 2 d',
			},
			{
				id: '4',
				tipo: 'troca',
				detalhe: 'Letícia Prado · de Vista Norte T1 · 1104 para T2 · 806 · cliente quer dois quartos',
				pedidoPor: 'Camila Rocha',
				quando: 'há 4 h',
			},
			{
				id: '5',
				tipo: 'cancelamento',
				detalhe: 'Marcos Vinícius Dias · desistiu após a visita',
				pedidoPor: 'Paulo Nunes',
				quando: 'há 6 h',
			},
		],
	},
}
