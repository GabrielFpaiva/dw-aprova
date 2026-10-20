import type { Meta, StoryObj } from '@storybook/react-vite'
import { TipoDeRenda } from './TipoDeRenda'

const meta: Meta<typeof TipoDeRenda> = {
	title: 'Pré-aprovação/05B · Tipo de renda',
	component: TipoDeRenda,
	args: { aoEscolher: () => {}, aoVoltar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof TipoDeRenda> = { parameters: { fidelity: { pen: 't72xN7' } } }
export const Gravando: StoryObj<typeof TipoDeRenda> = { args: { ocupado: 'FORMAL' } }
export const ComErro: StoryObj<typeof TipoDeRenda> = {
	args: { erro: 'Sem conexão. Confira a internet e tente de novo.' },
}
