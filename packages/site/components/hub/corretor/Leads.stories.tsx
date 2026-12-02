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
	// o desenho do pen (K18Emj): "8 leads" e o botão "Mais recentes" na linha da busca
	total: 8,
	ordem: { ordem: 'RECENTES', aoTrocar: () => {} },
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
			podeEncerrar: true,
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
			podeEncerrar: true,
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
			podeEncerrar: true,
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
			podeEncerrar: true,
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
			podeEncerrar: true,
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

/** A aba "Recuperado" aberta, como `?estado=RECUPERADO` a abre (125-A, D-6): sem lead nela, "0 leads" e a frase da tabela. Fora da régua. */
export const NaAbaRecuperado: StoryObj<typeof LeadsDoCorretor> = {
	args: { ...FILA, abaAtiva: 'RECUPERADO', total: 0, leads: [] },
}

/** O fundo da B03 e da B03.1 no pen: a mesma fila, sem o "Encerrar". */
const FILA_SEM_ENCERRAR: LeadsDoCorretorProps = {
	...FILA,
	leads: FILA.leads.map(({ podeEncerrar: _, ...lead }) => lead),
}

/** B03 · o diálogo de liberação, por cima da mesma fila. */
export const Liberando: StoryObj<typeof LeadsDoCorretor> = {
	parameters: { fidelity: { pen: 'ZcQjY', kind: 'screens' } },
	args: {
		...FILA_SEM_ENCERRAR,
		liberacao: {
			lead: 'Ana Paula Moreira · CPF •••.318.•••-••',
			explicacao:
				'O lead foi bloqueado na simulação por restrição no CPF. Liberar permite que ele siga o cadastro no app. A ação não precisa de aprovação, mas fica registrada na auditoria com o seu nome.',
			motivo: 'Cliente comprovou renda por extrato bancário dos últimos 6 meses.',
			registro: 'Registro imutável · 3 de setembro, 09:48 · Marina Souza',
		},
	},
}

/** B03.1 · o diálogo de encerrar o lead (task 101), por cima da fila. */
export const Encerrando: StoryObj<typeof LeadsDoCorretor> = {
	parameters: { fidelity: { pen: 'C7IQs', kind: 'screens' } },
	args: {
		...FILA_SEM_ENCERRAR,
		encerramento: { nome: 'Ana Paula Moreira', detalhe: 'CPF •••.318.•••-••' },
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
