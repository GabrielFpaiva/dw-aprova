import type { Meta, StoryObj } from '@storybook/react-vite'
import { DadosDeContato } from './DadosDeContato'

const meta: Meta<typeof DadosDeContato> = {
	title: 'Pré-aprovação/05K · Seus dados de contato',
	component: DadosDeContato,
	args: {
		nome: '',
		whatsapp: '',
		podeContinuar: false,
		aoMudarNome: () => {},
		aoMudarWhatsapp: () => {},
		aoContinuar: () => {},
		aoSair: () => {},
	},
}
export default meta

export const Preenchida: StoryObj<typeof DadosDeContato> = {
	args: { nome: 'Maria de Souza Lima', whatsapp: '83999990000', podeContinuar: true },
	parameters: { fidelity: { pen: 'aQA7X' } },
}
export const Vazia: StoryObj<typeof DadosDeContato> = {}
export const ComErro: StoryObj<typeof DadosDeContato> = {
	args: { ...Preenchida.args, erro: 'Confira os dados e tente de novo.' },
}
