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

export const A14Formulario: Story = {
	name: 'A14 · Formulário',
	parameters: { fidelity: { pen: 'CBEL2', kind: 'screens' } },
}

/** Depois de enviado, a caixa aparece marcada: só se envia com ela. */
const ENVIADO = {
	nome: 'Ana Paula Santos',
	cpf: '312.884.705-19',
	telefone: '(83) 9 9912-4477',
	email: 'ana.paula.santos@gmail.com',
	corretorId: 'marina',
	consentimento: true,
}

export const A14_1CpfJaCadastrado: Story = {
	name: 'A14.1 · CPF já cadastrado',
	parameters: { fidelity: { pen: 'e5KXjt', kind: 'screens' } },
	args: {
		valores: ENVIADO,
		estado: {
			tipo: 'cpf-existente',
			existente: {
				nome: 'Ana Paula Santos',
				detalhe: '312.884.705-19 · carteira de Marina Souza',
				quando: 'Cadastrado em 04/03/2026',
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

export const A14_3ClienteCriado: Story = {
	name: 'A14.3 · Cliente criado e liberado',
	parameters: { fidelity: { pen: 'Gaig5', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criado', credito: 'LIBERADO' } },
}

/** Sem bureau configurado: o cliente nasce sem consulta, e a tela não tem linha de crédito. Sem pen. */
export const A14_3SemBureau: Story = {
	name: 'A14.3 · Cliente criado sem consulta (bureau desligado)',
	args: { valores: ENVIADO, estado: { tipo: 'criado', credito: null } },
}

export const A14_4CriandoCliente: Story = {
	name: 'A14.4 · Criando cliente',
	parameters: { fidelity: { pen: 'u4qiOd', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criando' } },
}

export const A14_5ClienteCriadoEBloqueado: Story = {
	name: 'A14.5 · Cliente criado e bloqueado',
	parameters: { fidelity: { pen: 'hFTFk', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criado', credito: 'BLOQUEADO' } },
}

export const A14_6ConsultaSemResposta: Story = {
	name: 'A14.6 · Consulta sem resposta',
	parameters: { fidelity: { pen: 'XSMky', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criado', credito: 'FALHOU' } },
}
