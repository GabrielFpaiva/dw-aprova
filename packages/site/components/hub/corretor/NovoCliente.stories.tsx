import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { NovoCliente } from '../admin/NovoCliente'

/** A A14 vista pelo corretor: sem corretor responsável, o cliente nasce na carteira de quem cadastra. */
const meta: Meta<typeof NovoCliente> = {
	title: 'Hub/Corretor/B14 Novo cliente',
	component: NovoCliente,
	parameters: { layout: 'fullscreen' },
	args: {
		iniciais: 'MS',
		quem: 'CORRETOR',
		valores: {
			nome: 'Ana Paula Santos',
			cpf: '312.884.705-19',
			telefone: '(83) 9 9912-4477',
			email: 'ana.paula.santos@gmail.com',
			corretorId: '',
			consentimento: false,
		},
		corretores: [],
		estado: { tipo: 'formulario' },
	},
}
export default meta

type Story = StoryObj<typeof NovoCliente>

export const B14NovoCliente: Story = {
	name: 'B14 · Novo cliente',
	parameters: { fidelity: { pen: 'dKog9', kind: 'screens' } },
}

export const B15ClienteCriadoEBloqueado: Story = {
	name: 'B15 · Cliente criado e bloqueado',
	parameters: { fidelity: { pen: 'TpWaq', kind: 'screens' } },
	args: {
		valores: {
			nome: 'Ana Paula Santos',
			cpf: '312.884.705-19',
			telefone: '(83) 9 9912-4477',
			email: 'ana.paula.santos@gmail.com',
			corretorId: '',
			consentimento: true,
		},
		estado: { tipo: 'criado', credito: 'BLOQUEADO' },
	},
}
