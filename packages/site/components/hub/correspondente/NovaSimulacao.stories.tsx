import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { DialogoNovaSimulacao } from './NovaSimulacao'

/** Sem nó no pen: o diálogo usa a casca dos outros, e a régua não o mede. */
const meta: Meta<typeof DialogoNovaSimulacao> = {
	title: 'Hub/Correspondente/Nova simulação (diálogo)',
	component: DialogoNovaSimulacao,
	parameters: { layout: 'fullscreen' },
}
export default meta

type Historia = StoryObj<typeof DialogoNovaSimulacao>

const OPCOES = [
	{ valor: '1', rotulo: 'Ana Paula Santos · Reserva do Vale · T2 · 411' },
	{ valor: '2', rotulo: 'Carlos Henrique Lima · Vista Norte · T1 · 302' },
	{ valor: '3', rotulo: 'Thiago Souza · Reserva do Vale · T1 · 704' },
]

export const Escolhido: Historia = { args: { opcoes: OPCOES, escolhido: '2' } }

export const SemEscolha: Historia = { args: { opcoes: OPCOES, escolhido: '' } }

export const Carregando: Historia = { args: { opcoes: null, escolhido: '' } }

export const Abrindo: Historia = { args: { opcoes: OPCOES, escolhido: '2', indo: true } }

/** A fila traz até 50 linhas por aba: o que não coube é avisado acima do campo. */
export const ListaCortada: Historia = { args: { opcoes: OPCOES, escolhido: '', deFora: 3 } }

export const NenhumProcesso: Historia = { args: { opcoes: [], escolhido: '' } }

export const Erro: Historia = {
	args: {
		opcoes: null,
		escolhido: '',
		erro: 'Não deu para carregar os processos agora. Feche e tente de novo.',
	},
}
