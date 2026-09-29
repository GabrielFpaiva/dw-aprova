import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { LeadsDoCorretor, type LeadsDoCorretorProps } from './Leads'

const meta: Meta<typeof LeadsDoCorretor> = {
	title: 'Hub/Corretor/B02 Meus leads',
	component: LeadsDoCorretor,
	parameters: { layout: 'fullscreen' },
}
export default meta

const FILA: LeadsDoCorretorProps = {
	iniciais: 'MS',
	subtitulo: '7 pessoas bloqueadas na simulação que ainda podem virar cliente',
	abaAtiva: 'TODOS',
	busca: '',
	contagem: {
		TODOS: 8,
		NOVO: 2,
		CONTATO_PENDENTE: 3,
		CONTATO_REALIZADO: 1,
		EM_AVALIACAO: 1,
		RECUPERADO: 0,
		SEM_POSSIBILIDADE: 1,
	},
	leads: [
		{
			id: '1',
			nome: 'Ana Paula Moreira',
			cpf: '•••.318.•••-••',
			motivo: 'Restrição no CPF',
			espera: '2 d',
			estado: 'CONTATO_PENDENTE',
			podeLiberar: true,
			contato: 'Registrar',
		},
		{
			id: '2',
			nome: 'Roberto Nunes Filho',
			cpf: '•••.702.•••-••',
			motivo: 'Renda abaixo do mínimo',
			espera: '1 d',
			estado: 'NOVO',
			podeLiberar: true,
			contato: 'Registrar',
		},
		{
			id: '3',
			nome: 'Sandra Lima',
			cpf: '•••.145.•••-••',
			motivo: 'Restrição no CPF',
			espera: '4 h',
			estado: 'CONTATO_REALIZADO',
			podeLiberar: true,
			contato: 'Registrar',
		},
		{
			id: '4',
			nome: 'Marcos Vinícius Dias',
			cpf: '•••.889.•••-••',
			motivo: 'Sem comprovação de renda',
			espera: '6 d',
			estado: 'EM_AVALIACAO',
			podeLiberar: true,
			contato: 'Registrar',
		},
		{
			id: '5',
			nome: 'Camila Bezerra',
			cpf: '•••.470.•••-••',
			motivo: 'Restrição no CPF',
			espera: '3 h',
			estado: 'NOVO',
			podeLiberar: true,
			contato: 'Registrar',
		},
		{
			id: '6',
			nome: 'Igor Feitosa',
			cpf: '•••.226.•••-••',
			motivo: 'Renda abaixo do mínimo',
			espera: '5 d',
			estado: 'SEM_POSSIBILIDADE',
			podeLiberar: false,
			contato: 'Reabrir',
		},
	],
}

export const Padrao: StoryObj<typeof LeadsDoCorretor> = {
	parameters: { fidelity: { pen: 'K18Emj', kind: 'screens' } },
	args: FILA,
}

/** B03 · o diálogo de liberação, por cima da mesma fila. */
export const Liberando: StoryObj<typeof LeadsDoCorretor> = {
	parameters: { fidelity: { pen: 'ZcQjY', kind: 'screens' } },
	args: {
		...FILA,
		liberacao: {
			lead: 'Ana Paula Moreira · CPF •••.318.•••-••',
			explicacao:
				'O lead foi bloqueado na simulação por restrição no CPF. Liberar permite que ele siga o cadastro no app. A ação não precisa de aprovação, mas fica registrada na auditoria com o seu nome.',
			motivo: 'Cliente comprovou renda por extrato bancário dos últimos 6 meses.',
			registro: 'Registro imutável · 3 de setembro, 09:48 · Marina Souza',
		},
	},
}

/**
 * B03 de um lead do "Novo lead" com origem e a observação mais longa que a API aceita (500): o diálogo
 * cresce, e o corpo rola para o rodapé caber (revisar-pr da origem, task 18). Fora da régua: o pen não
 * tem estes dados.
 */
export const LiberandoComOrigem: StoryObj<typeof LeadsDoCorretor> = {
	args: {
		...FILA,
		liberacao: {
			...(Liberando.args?.liberacao as NonNullable<LeadsDoCorretorProps['liberacao']>),
			origem: 'Indicação',
			observacao: 'Quer 2 quartos perto do centro, liga depois das 18h. '.repeat(10).slice(0, 500),
		},
	},
}

/** A fila sem lead: a tabela diz isso, em vez de ficar só no cabeçalho (anexo B, item 45). */
export const Vazia: StoryObj<typeof LeadsDoCorretor> = {
	args: {
		...FILA,
		leads: [],
		contagem: Object.fromEntries(Object.keys(FILA.contagem).map(k => [k, 0])) as typeof FILA.contagem,
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B02} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}

/**
 * A análise de crédito do "Novo lead" na fila (task 18): o reprovado com o motivo e a liberação; o
 * pendente com "Tentar de novo" e sem a liberação, que espera a consulta. Sem nó no pen: fora da régua.
 */
export const AnaliseDeCredito: StoryObj<typeof LeadsDoCorretor> = {
	args: {
		...FILA,
		contagem: { ...FILA.contagem, TODOS: 2, NOVO: 2 },
		leads: [
			{
				id: 'r',
				nome: 'Marcos Vieira',
				cpf: '•••.982.•••-••',
				motivo: 'Crédito reprovado na consulta',
				espera: '1 h',
				estado: 'NOVO',
				podeLiberar: true,
				contato: 'Registrar',
			},
			{
				id: 'p',
				nome: 'Letícia Prado',
				cpf: '•••.533.•••-••',
				motivo: 'Consulta de crédito pendente',
				espera: '20 min',
				estado: 'NOVO',
				podeLiberar: false,
				contato: 'Registrar',
				creditoPendente: true,
			},
		],
		aoTentarDeNovo: () => {},
	},
}
