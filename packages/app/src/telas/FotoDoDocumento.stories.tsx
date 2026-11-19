import type { Meta, StoryObj } from '@storybook/react-vite'
import { FotoDoDocumento } from './FotoDoDocumento'

const meta: Meta<typeof FotoDoDocumento> = {
	title: 'Identidade/04B · Foto do documento',
	component: FotoDoDocumento,
	args: { lado: 'frente', aoEscolher: () => {}, aoVoltar: () => {} },
}
export default meta

export const Frente: StoryObj<typeof FotoDoDocumento> = { parameters: { fidelity: { pen: 'zheKP' } } }
export const Verso: StoryObj<typeof FotoDoDocumento> = {
	args: { lado: 'verso' },
	parameters: { fidelity: { pen: 'KjCG8' } },
}
