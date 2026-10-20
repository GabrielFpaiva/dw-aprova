import type { Meta, StoryObj } from '@storybook/react-vite'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { DocumentoDevolvido } from './DocumentoDevolvido'

const meta: Meta<typeof DocumentoDevolvido> = {
	title: 'Pré-aprovação/05I · Documento devolvido',
	component: DocumentoDevolvido,
	args: { urlDoWhatsapp: WHATSAPP_DA_DW, aoReenviar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof DocumentoDevolvido> = {
	args: { devolvidos: [{ tipo: 'CONTRACHEQUE', motivo: 'A foto ficou embaçada e não deu para ler.' }] },
	parameters: { fidelity: { pen: 'CONNP' } },
}
export const Dois: StoryObj<typeof DocumentoDevolvido> = {
	args: {
		devolvidos: [
			{ tipo: 'CONTRACHEQUE', motivo: 'A foto ficou embaçada e não deu para ler.' },
			{ tipo: 'COMPROVANTE_RESIDENCIA', motivo: null },
		],
	},
}
