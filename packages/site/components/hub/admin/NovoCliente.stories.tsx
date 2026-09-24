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
			consentimento: false,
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

/** Os valores já digitados e o consentimento confirmado, como nas telas depois do envio. */
const confirmado = {
	nome: 'Ana Paula Santos',
	cpf: '312.884.705-19',
	telefone: '(83) 9 9912-4477',
	email: 'ana.paula.santos@gmail.com',
	corretorId: 'marina',
	consentimento: true,
}

export const A14Formulario: Story = {
	name: 'A14 · Formulário',
	parameters: { fidelity: { pen: 'CBEL2', kind: 'screens' } },
}

export const A14_1CpfJaCadastrado: Story = {
	name: 'A14.1 · CPF já cadastrado',
	parameters: { fidelity: { pen: 'e5KXjt', kind: 'screens' } },
	args: {
		valores: confirmado,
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
			consentimento: false,
		},
		estado: {
			tipo: 'invalido',
			erros: {
				cpf: { mensagem: 'CPF incompleto. Confira os 11 dígitos.', pendencia: 'Faltou um dígito' },
				email: { mensagem: 'Falta o domínio depois do @.', pendencia: 'Endereço sem domínio' },
				consentimento: {
					mensagem: 'Confirme que a pessoa autorizou a consulta do CPF.',
					pendencia: 'Falta confirmar',
				},
			},
		},
	},
}

export const A14_3ClienteCriadoELiberado: Story = {
	name: 'A14.3 · Cliente criado e liberado',
	parameters: { fidelity: { pen: 'Gaig5', kind: 'screens' } },
	args: { valores: confirmado, estado: { tipo: 'criado', credito: { resultado: 'LIBERADO' } } },
}

export const A14_4CriandoCliente: Story = {
	name: 'A14.4 · Criando cliente',
	parameters: { fidelity: { pen: 'u4qiOd', kind: 'screens' } },
	args: { valores: confirmado, estado: { tipo: 'criando' } },
}

export const A14_5ClienteCriadoEBloqueado: Story = {
	name: 'A14.5 · Cliente criado e bloqueado',
	parameters: { fidelity: { pen: 'hFTFk', kind: 'screens' } },
	args: {
		valores: confirmado,
		estado: { tipo: 'criado', credito: { resultado: 'BLOQUEADO', leadDe: 'Marina Souza' } },
	},
}

export const A14_6ConsultaSemResposta: Story = {
	name: 'A14.6 · Consulta sem resposta',
	parameters: { fidelity: { pen: 'XSMky', kind: 'screens' } },
	args: { valores: confirmado, estado: { tipo: 'criado', credito: { resultado: 'SEM_RESPOSTA' } } },
}

export const B14NovoClientePeloCorretor: Story = {
	name: 'B14 · Novo cliente (corretor)',
	parameters: { fidelity: { pen: 'dKog9', kind: 'screens' } },
	args: { iniciais: 'MS', modo: 'corretor', estado: { tipo: 'formulario' } },
}

export const B15ClienteCriadoEBloqueadoCorretor: Story = {
	name: 'B15 · Cliente criado e bloqueado (corretor)',
	parameters: { fidelity: { pen: 'TpWaq', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		modo: 'corretor',
		valores: confirmado,
		estado: { tipo: 'criado', credito: { resultado: 'BLOQUEADO', leadDe: 'Marina Souza' } },
	},
}
