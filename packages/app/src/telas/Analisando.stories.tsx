import type { Meta, StoryObj } from '@storybook/react-vite'
import { Analisando } from './Analisando'

const meta: Meta<typeof Analisando> = { title: 'Explorar/05 · Analisando', component: Analisando }
export default meta

export const Padrao: StoryObj<typeof Analisando> = { parameters: { fidelity: { pen: 'BFXIr' } } }
