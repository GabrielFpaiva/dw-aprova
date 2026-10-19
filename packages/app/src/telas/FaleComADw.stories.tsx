import type { Meta, StoryObj } from '@storybook/react-vite'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { FaleComADw } from './FaleComADw'

const meta: Meta<typeof FaleComADw> = {
	title: 'Entrada/04.3 · Fale com a DW',
	component: FaleComADw,
	args: { urlDoWhatsapp: WHATSAPP_DA_DW, aoVoltar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof FaleComADw> = { parameters: { fidelity: { pen: 'J6jWy' } } }
