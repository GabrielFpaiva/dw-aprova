import type { Meta, StoryObj } from '@storybook/react-vite'
import { ResultadoPrecisaAvaliar } from './ResultadoPrecisaAvaliar'

const meta: Meta<typeof ResultadoPrecisaAvaliar> = {
	title: 'Explorar/07 · Resultado — precisa avaliar',
	component: ResultadoPrecisaAvaliar,
	args: { aoVer: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof ResultadoPrecisaAvaliar> = { parameters: { fidelity: { pen: 'LFONu' } } }
