import type { Meta, StoryObj } from '@storybook/react-vite'
import { Comprovante } from './Comprovante'

const meta: Meta<typeof Comprovante> = {
	title: 'Pré-aprovação/05E · Comprovante de residência',
	component: Comprovante,
	args: {
		progresso: { enviados: 3, total: 4 },
		aoEnviarFoto: () => {},
		aoEnviarArquivo: () => {},
		aoVoltar: () => {},
	},
}
export default meta

export const Padrao: StoryObj<typeof Comprovante> = { parameters: { fidelity: { pen: 'tNssP' } } }
export const Enviando: StoryObj<typeof Comprovante> = { args: { ocupado: true } }
export const ComErro: StoryObj<typeof Comprovante> = { args: { erro: 'Envie uma foto ou um PDF.' } }
