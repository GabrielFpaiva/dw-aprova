import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { LeadsParaRecuperar } from './LeadsParaRecuperar'

const meta: Meta<typeof LeadsParaRecuperar> = {
	title: 'Hub/Admin/A02 Leads para recuperar',
	component: LeadsParaRecuperar,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof LeadsParaRecuperar> = {
	parameters: { fidelity: { pen: 'lQNyh', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		filtroCorretor: 'Todos os corretores',
		bloqueados: { valor: 34, detalhe: '8 novos esta semana' },
		contatoPendente: { valor: 12, detalhe: '4 vencendo o prazo' },
		recuperadosNoMes: { valor: 19, detalhe: '56% dos contatados' },
		contagem: {
			TODOS: 34,
			NOVO: 8,
			CONTATO_PENDENTE: 12,
			CONTATO_REALIZADO: 7,
			EM_AVALIACAO: 4,
			RECUPERADO: 3,
		},
		abaAtiva: 'TODOS',
		leads: [
			{
				id: '1',
				nome: 'Ana Paula Moreira',
				cpf: '•••.318.•••-••',
				motivo: 'Restrição no CPF',
				corretor: 'Camila Rocha',
				espera: '2 d',
				estado: 'CONTATO_PENDENTE',
			},
			{
				id: '2',
				nome: 'Roberto Nunes Filho',
				cpf: '•••.702.•••-••',
				motivo: 'Renda abaixo do mínimo',
				corretor: 'Diego Barros',
				espera: '1 d',
				estado: 'NOVO',
			},
			{
				id: '3',
				nome: 'Sandra Lima',
				cpf: '•••.145.•••-••',
				motivo: 'Restrição no CPF',
				corretor: 'Marina Souza',
				espera: '4 h',
				estado: 'CONTATO_REALIZADO',
			},
			{
				id: '4',
				nome: 'Marcos Vinícius Dias',
				cpf: '•••.889.•••-••',
				motivo: 'Sem comprovação de renda',
				corretor: 'Paulo Nunes',
				espera: '6 d',
				estado: 'EM_AVALIACAO',
			},
			{
				id: '5',
				nome: 'Juliana Prado',
				cpf: '•••.033.•••-••',
				motivo: 'Restrição no CPF',
				corretor: 'Camila Rocha',
				espera: '3 d',
				estado: 'RECUPERADO',
			},
		],
	},
}
