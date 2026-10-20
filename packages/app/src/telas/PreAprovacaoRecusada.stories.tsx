import type { Meta, StoryObj } from '@storybook/react-vite'
import { PreAprovacaoRecusada } from './PreAprovacaoRecusada'

const meta: Meta<typeof PreAprovacaoRecusada> = {
	title: 'Pré-aprovação/05J · Recusada',
	component: PreAprovacaoRecusada,
	args: { aoVerImoveis: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof PreAprovacaoRecusada> = { parameters: { fidelity: { pen: 'qRJer' } } }
