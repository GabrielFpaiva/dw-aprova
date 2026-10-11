import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRESPONDENTE } from './conectadas/navbar'
import { Disponibilidade } from './Disponibilidade'

const meta: Meta<typeof Disponibilidade> = {
	title: 'Hub/Correspondente/C06 Minha disponibilidade',
	component: Disponibilidade,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Disponibilidade> = {
	parameters: { fidelity: { pen: 'JD0Ua', kind: 'screens' } },
	args: {
		iniciais: 'RC',
		processosAtivos: { valor: 23, detalhe: 'maior carga da equipe' },
		concluidosNoMes: { valor: 7, detalhe: 'média da equipe: 5' },
		tempoMedio: { valor: '19 dias', detalhe: 'da análise à primeira resposta' },
		disponivel: true,
		avisarPorEmail: true,
		maiorCarga: true,
		equipe: [
			{ id: '1', nome: 'Rodrigo Caldas', iniciais: 'RC', processos: 23, voce: true },
			{ id: '2', nome: 'Fernanda Melo', iniciais: 'FM', processos: 19, voce: false },
			{ id: '3', nome: 'Luiz Tavares', iniciais: 'LT', processos: 11, voce: false },
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.C06} navbar={{ ...NAVBAR_DO_CORRESPONDENTE, iniciais: 'RC' }} />
	),
}
