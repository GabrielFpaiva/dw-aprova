import type { Meta, StoryObj } from '@storybook/react-vite'
import { Abertura } from './Abertura'

const meta: Meta<typeof Abertura> = {
	title: 'Entrada/01 · Abertura',
	component: Abertura,
	args: { aoComecar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof Abertura> = { parameters: { fidelity: { pen: 'vHulV' } } }
export const SessaoTerminou: StoryObj<typeof Abertura> = {
	args: { aviso: 'Sua sessão terminou. Entre de novo com o seu CPF.' },
	parameters: { fidelity: { pen: 'qBToN' } },
}
