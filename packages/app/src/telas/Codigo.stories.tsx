import type { Meta, StoryObj } from '@storybook/react-vite'
import { Codigo } from './Codigo'

const meta: Meta<typeof Codigo> = {
	title: 'Entrada/04.2 · Código',
	component: Codigo,
	args: {
		destino: 'm***@gmail.com',
		valor: '',
		aoMudar: () => {},
		aoEntrar: () => {},
		aoReenviar: () => {},
		aoVoltar: () => {},
		segundosParaReenviar: 24,
		ocupado: false,
	},
}
export default meta

export const Vazio: StoryObj<typeof Codigo> = { parameters: { fidelity: { pen: 'sdlnV' } } }
export const ComErro: StoryObj<typeof Codigo> = {
	args: { valor: '482917', erro: 'Código errado. Restam 4 tentativas.', segundosParaReenviar: 0 },
	parameters: { fidelity: { pen: 'aUzdz' } },
}
