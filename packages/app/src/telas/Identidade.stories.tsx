import type { Meta, StoryObj } from '@storybook/react-vite'
import { Identidade } from './Identidade'

const meta: Meta<typeof Identidade> = {
	title: 'Identidade/04A · Por que confirmar',
	component: Identidade,
	args: { aceito: false, aoAceitar: () => {}, aoComecar: () => {}, aoVoltar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof Identidade> = { parameters: { fidelity: { pen: 'qiImT' } } }
export const AceiteMarcado: StoryObj<typeof Identidade> = {
	args: { aceito: true },
	parameters: { fidelity: { pen: 'wuuc0' } },
}
export const Abrindo: StoryObj<typeof Identidade> = { args: { aceito: true, ocupado: true } }
export const ComErro: StoryObj<typeof Identidade> = {
	args: {
		aceito: true,
		erro: 'Não foi possível abrir a verificação agora. Tente de novo em alguns minutos.',
	},
}
