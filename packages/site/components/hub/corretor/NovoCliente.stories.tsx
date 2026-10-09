import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { NovoCliente } from '../gerente/NovoCliente'

/** A A14 vista pelo corretor: sem corretor responsável, o cliente nasce na carteira de quem cadastra. */
const meta: Meta<typeof NovoCliente> = {
	title: 'Hub/Corretor/B14 Novo cliente',
	component: NovoCliente,
	parameters: { layout: 'fullscreen' },
	args: {
		iniciais: 'MS',
		valores: {
			nome: 'Ana Paula Santos',
			cpf: '312.884.705-19',
			telefone: '(83) 9 9912-4477',
			email: 'ana.paula.santos@gmail.com',
			estadoCivil: '',
			primeiroImovel: '',
		},
		estado: { tipo: 'formulario' },
	},
}
export default meta

type Story = StoryObj<typeof NovoCliente>

/** O que foi enviado. A caixa da consulta do CPF saiu com a task 58 (o Serasa saiu do fluxo). */
const ENVIADO = {
	nome: 'Ana Paula Santos',
	cpf: '312.884.705-19',
	telefone: '(83) 9 9912-4477',
	email: 'ana.paula.santos@gmail.com',
	estadoCivil: 'CASADO',
	primeiroImovel: 'SIM',
}

export const B14NovoCliente: Story = {
	name: 'B14 · Novo cliente',
	parameters: { fidelity: { pen: 'dKog9', kind: 'screens' } },
}

export const B15ClienteCriadoEBloqueado: Story = {
	name: 'B15 · Cliente criado e bloqueado',
	parameters: { fidelity: { pen: 'TpWaq', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criado', credito: 'BLOQUEADO' } },
}

/*
 * B15, B14.4 e B14.6 (o desfecho da consulta de crédito) não têm mais caminho na tela desde a task 58:
 * a API devolve `resultado: null`, e a tela ligada abre o cliente. Ficam como histórias do pen até a
 * revisão dele (task 36).
 *
 * Os outros estados da B14. O pen os desenhou primeiro na versão do admin (A14.1 a A14.6), que saiu
 * na fase 2E; na limpeza do pen da fase 3 eles viraram B14.1 a B14.6, na versão do corretor.
 */

export const CpfJaCadastrado: Story = {
	name: 'B14 · CPF já cadastrado na sua carteira',
	parameters: { fidelity: { pen: 'Qy17B', kind: 'screens' } },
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

export const ErroDeValidacao: Story = {
	name: 'B14 · Erro de validação',
	parameters: { fidelity: { pen: 'k4ziWm', kind: 'screens' } },
	args: {
		valores: {
			nome: 'Ana Paula Santos',
			cpf: '312.884.705-1',
			telefone: '(83) 9 9912-4477',
			email: 'ana.paula.santos@gmail',
			estadoCivil: 'CASADO',
			primeiroImovel: 'SIM',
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

export const CriandoCliente: Story = {
	name: 'B14 · Criando cliente',
	parameters: { fidelity: { pen: 'i18btP', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criando' } },
}

export const ClienteCriado: Story = {
	name: 'B14 · Cliente criado e liberado',
	parameters: { fidelity: { pen: 'nWxbY', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criado', credito: 'LIBERADO' } },
}

/** Sem bureau configurado: o cliente nasce sem consulta, e a tela não tem linha de crédito. */
export const SemBureau: Story = {
	name: 'B14 · Cliente criado sem consulta (bureau desligado)',
	parameters: { fidelity: { pen: 'WWQvn', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criado', credito: null } },
}

export const ConsultaSemResposta: Story = {
	name: 'B14 · Consulta sem resposta',
	parameters: { fidelity: { pen: 'L4JZLu', kind: 'screens' } },
	args: { valores: ENVIADO, estado: { tipo: 'criado', credito: 'FALHOU' } },
}

/**
 * Task 57: o estado civil, declarado no cadastro no lugar da certidão. O pen ainda não tem o campo:
 * sem régua de fidelidade até ele ser desenhado.
 */
export const SemEstadoCivil: Story = {
	name: 'B14 · Sem estado civil',
	args: {
		valores: { ...ENVIADO, estadoCivil: '' },
		estado: {
			tipo: 'invalido',
			erros: { estadoCivil: { mensagem: 'Escolha o estado civil.', pendencia: 'Estado civil em branco' } },
		},
	},
}
