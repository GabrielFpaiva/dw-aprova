import type { Meta, StoryObj } from '@storybook/react-vite'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { IdentidadeNaoConfirmada } from './IdentidadeNaoConfirmada'

const meta: Meta<typeof IdentidadeNaoConfirmada> = {
	title: 'Identidade/04H · Não confirmado',
	component: IdentidadeNaoConfirmada,
	args: { motivo: 'rosto', urlDoWhatsapp: WHATSAPP_DA_DW, aoTentarDeNovo: () => {}, aoVoltar: () => {} },
}
export default meta

export const Rosto: StoryObj<typeof IdentidadeNaoConfirmada> = { parameters: { fidelity: { pen: 'kiKGu' } } }
export const Documento: StoryObj<typeof IdentidadeNaoConfirmada> = {
	args: { motivo: 'documento' },
	parameters: { fidelity: { pen: 'ExqfG' } },
}
export const Esgotado: StoryObj<typeof IdentidadeNaoConfirmada> = {
	args: { motivo: 'esgotado' },
	parameters: { fidelity: { pen: 'O4di3H' } },
}
