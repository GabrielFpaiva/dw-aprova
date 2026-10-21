import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ContaDesativada } from './ContaDesativada'

const meta: Meta<typeof ContaDesativada> = {
	title: 'Hub/Acesso/Conta desativada',
	component: ContaDesativada,
	parameters: { layout: 'fullscreen' },
	args: {
		situacao: 'desativada',
		email: 'marina.souza@dwimoveisjp.com.br',
		emVoo: null,
		aoSair: () => {},
		aoTentarDeNovo: () => {},
	},
}
export default meta

export const Desativada: StoryObj<typeof ContaDesativada> = {
	parameters: { fidelity: { pen: 'uhLJl', kind: 'screens' } },
}

/** A leitura do aviso falhou (rede, 5xx): a tela não afirma a conta desativada e oferece "Tentar de novo". */
export const LeituraFalhou: StoryObj<typeof ContaDesativada> = {
	args: { situacao: 'falha' },
}

/** "Tentar de novo" em voo: o corpo fica, o botão mostra o andamento e o "Sair" fica sem ação. */
export const TentandoDeNovo: StoryObj<typeof ContaDesativada> = {
	args: { situacao: 'falha', emVoo: 'tentar' },
}
