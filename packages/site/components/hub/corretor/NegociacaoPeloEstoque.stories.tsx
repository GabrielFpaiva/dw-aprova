import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { DialogoNegociacaoPeloEstoque } from './NegociacaoPeloEstoque'

/** Sem nó no pen: o diálogo usa a casca dos outros, e a régua não o mede. */
const meta: Meta<typeof DialogoNegociacaoPeloEstoque> = {
	title: 'Hub/Corretor/B10 Iniciar negociação (diálogo)',
	component: DialogoNegociacaoPeloEstoque,
	parameters: { layout: 'fullscreen' },
}
export default meta

type Historia = StoryObj<typeof DialogoNegociacaoPeloEstoque>

const OPCOES = [
	{ valor: '1', rotulo: 'Ana Paula Santos · Reserva do Vale · T2 · 411' },
	{ valor: '2', rotulo: 'Marcos Vieira · 2 unidades escolhidas' },
	{ valor: '3', rotulo: 'Thiago Souza · Vista Norte · T1 · 302' },
]

export const Escolhido: Historia = { args: { opcoes: OPCOES, escolhido: '3' } }

export const SemEscolha: Historia = { args: { opcoes: OPCOES, escolhido: '' } }

export const Carregando: Historia = { args: { opcoes: null, escolhido: '' } }

export const Abrindo: Historia = { args: { opcoes: OPCOES, escolhido: '3', indo: true } }

export const NenhumCliente: Historia = { args: { opcoes: [], escolhido: '' } }

export const Erro: Historia = {
	args: {
		opcoes: null,
		escolhido: '',
		erro: 'Não deu para carregar os clientes agora. Feche e tente de novo.',
	},
}
