import type { Meta, StoryObj } from '@storybook/react-vite'
import { IdentidadeConfirmada } from './IdentidadeConfirmada'

const meta: Meta<typeof IdentidadeConfirmada> = {
	title: 'Identidade/04G · Identidade confirmada',
	component: IdentidadeConfirmada,
	args: { aoContinuar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof IdentidadeConfirmada> = { parameters: { fidelity: { pen: 'w6KKiH' } } }
