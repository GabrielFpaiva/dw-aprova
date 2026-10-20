import type { Meta, StoryObj } from '@storybook/react-vite'
import { CriarConta } from './CriarConta'

const meta: Meta<typeof CriarConta> = {
	title: 'Pré-aprovação/05K · Criar meu acesso',
	component: CriarConta,
	args: {
		nome: '',
		whatsapp: '',
		podeCriar: false,
		aoMudarNome: () => {},
		aoMudarWhatsapp: () => {},
		aoCriar: () => {},
	},
}
export default meta

export const Preenchida: StoryObj<typeof CriarConta> = {
	args: { nome: 'Maria de Souza Lima', whatsapp: '83999990000', podeCriar: true },
	parameters: { fidelity: { pen: 'aQA7X' } },
}
export const Vazia: StoryObj<typeof CriarConta> = {}
export const ComErro: StoryObj<typeof CriarConta> = {
	args: { ...Preenchida.args, erro: 'Esse WhatsApp já está em outro cadastro. Fale com a DW.' },
}
