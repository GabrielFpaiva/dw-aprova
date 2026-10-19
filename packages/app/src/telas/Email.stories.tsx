import type { Meta, StoryObj } from '@storybook/react-vite'
import { Email } from './Email'

const meta: Meta<typeof Email> = {
	title: 'Entrada/04.1 · E-mail',
	component: Email,
	args: { valor: '', aoMudar: () => {}, aoContinuar: () => {}, aoVoltar: () => {}, ocupado: false },
}
export default meta

export const Vazio: StoryObj<typeof Email> = { parameters: { fidelity: { pen: 'xk62A' } } }
export const ComErro: StoryObj<typeof Email> = {
	args: { valor: 'maria@gmail', erro: 'Confira o e-mail.' },
}
