import type { Meta, StoryObj } from '@storybook/react-vite'
import { PreAprovacaoEmAnalise } from './PreAprovacaoEmAnalise'

const meta: Meta<typeof PreAprovacaoEmAnalise> = {
	title: 'Pré-aprovação/05G · Em análise',
	component: PreAprovacaoEmAnalise,
	args: { aoVerImoveis: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof PreAprovacaoEmAnalise> = { parameters: { fidelity: { pen: 'oSDlw' } } }
