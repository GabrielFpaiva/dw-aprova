import type { Meta, StoryObj } from '@storybook/react-vite'
import { Selfie } from './Selfie'

const meta: Meta<typeof Selfie> = {
	title: 'Identidade/04D · Selfie',
	component: Selfie,
	args: { estado: 'pronta', aoComecar: () => {}, aoVoltar: () => {} },
}
export default meta

export const Pisque: StoryObj<typeof Selfie> = { parameters: { fidelity: { pen: 'DqZ8O' } } }
export const PoucaLuz: StoryObj<typeof Selfie> = {
	args: { estado: 'medindo', escuro: true },
	parameters: { fidelity: { pen: 'ducZ4' } },
}
export const CameraBloqueada: StoryObj<typeof Selfie> = {
	args: { estado: 'camera-negada' },
	parameters: { fidelity: { pen: 'KEkI4' } },
}
export const NaoCarregou: StoryObj<typeof Selfie> = {
	args: { estado: 'nao-carregou' },
	parameters: { fidelity: { pen: 'ZAe9c' } },
}
