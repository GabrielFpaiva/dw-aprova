import type { Meta, StoryObj } from '@storybook/react-vite'
import { ResultadoPodeContinuar } from './ResultadoPodeContinuar'

const meta: Meta<typeof ResultadoPodeContinuar> = {
	title: 'Explorar/06 · Resultado — pode continuar',
	component: ResultadoPodeContinuar,
	args: { aoVer: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof ResultadoPodeContinuar> = { parameters: { fidelity: { pen: 'A96eq' } } }
