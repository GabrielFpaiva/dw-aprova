import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { NovoCliente } from './NovoCliente'

const meta: Meta<typeof NovoCliente> = {
	title: 'Hub/Admin/A14 Novo cliente',
	component: NovoCliente,
	parameters: { layout: 'fullscreen' },
	args: {
		iniciais: 'GF',
		valores: {
			nome: 'Ana Paula Santos',
			cpf: '312.884.705-19',
			telefone: '(83) 9 9912-4477',
			email: 'ana.paula.santos@gmail.com',
			corretorId: 'marina',
		},
		corretores: [
			{ valor: 'marina', rotulo: 'Marina Souza' },
			{ valor: 'rafael', rotulo: 'Rafael Costa' },
		],
		estado: { tipo: 'formulario' },
	},
}
export default meta

type Story = StoryObj<typeof NovoCliente>

export const A14Formulario: Story = {
	name: 'A14 · Formulário',
	parameters: { fidelity: { pen: 'CBEL2', kind: 'screens' } },
}

export const A14_1CpfJaCadastrado: Story = {
	name: 'A14.1 · CPF já cadastrado',
	parameters: { fidelity: { pen: 'e5KXjt', kind: 'screens' } },
	args: {
		estado: {
			tipo: 'cpf-existente',
			existente: {
				nome: 'Ana Paula Santos',
				detalhe: '312.884.705-19 · carteira de Marina Souza',
				cadastradoEm: '04/03/2026',
				resumo: '1 negociação ativa · 2 interesses',
				etapa: 'Em negociação',
			},
		},
	},
}

export const A14_2ErroDeValidacao: Story = {
	name: 'A14.2 · Erro de validação',
	parameters: { fidelity: { pen: 'aQuJt', kind: 'screens' } },
	args: {
		valores: {
			nome: 'Ana Paula Santos',
			cpf: '312.884.705-1',
			telefone: '(83) 9 9912-4477',
			email: 'ana.paula.santos@gmail',
			corretorId: 'marina',
		},
		estado: {
			tipo: 'invalido',
			erros: {
				cpf: { mensagem: 'CPF incompleto. Confira os 11 dígitos.', pendencia: 'Faltou um dígito' },
				email: { mensagem: 'Falta o domínio depois do @.', pendencia: 'Endereço sem domínio' },
			},
		},
	},
}

export const A14_3ClienteCriado: Story = {
	name: 'A14.3 · Cliente criado',
	parameters: { fidelity: { pen: 'Gaig5', kind: 'screens' } },
	args: { estado: { tipo: 'criado' } },
}

export const A14_4CriandoCliente: Story = {
	name: 'A14.4 · Criando cliente',
	parameters: { fidelity: { pen: 'u4qiOd', kind: 'screens' } },
	args: { estado: { tipo: 'criando' } },
}
