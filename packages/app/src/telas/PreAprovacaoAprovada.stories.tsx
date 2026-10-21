import type { Meta, StoryObj } from '@storybook/react-vite'
import { PreAprovacaoAprovada } from './PreAprovacaoAprovada'

const meta: Meta<typeof PreAprovacaoAprovada> = {
	title: 'Pré-aprovação/05H · Aprovada',
	component: PreAprovacaoAprovada,
	args: { aoCriar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof PreAprovacaoAprovada> = { parameters: { fidelity: { pen: 'Wq5C9' } } }
