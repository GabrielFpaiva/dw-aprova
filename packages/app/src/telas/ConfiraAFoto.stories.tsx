import type { Meta, StoryObj } from '@storybook/react-vite'
import { ConfiraAFoto } from './ConfiraAFoto'

const meta: Meta<typeof ConfiraAFoto> = {
	title: 'Identidade/04C · Confira a foto',
	component: ConfiraAFoto,
	args: { rostoEncontrado: true, aoContinuar: () => {}, aoRefazer: () => {}, aoVoltar: () => {} },
}
export default meta

export const ComRosto: StoryObj<typeof ConfiraAFoto> = { parameters: { fidelity: { pen: 'THjnw' } } }
export const SemRosto: StoryObj<typeof ConfiraAFoto> = {
	args: { rostoEncontrado: false },
	parameters: { fidelity: { pen: 'h0NVto' } },
}
