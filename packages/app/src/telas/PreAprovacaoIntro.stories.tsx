import type { Meta, StoryObj } from '@storybook/react-vite'
import { PreAprovacaoIntro } from './PreAprovacaoIntro'

const meta: Meta<typeof PreAprovacaoIntro> = {
	title: 'Pré-aprovação/05A · Introdução',
	component: PreAprovacaoIntro,
	args: { aoContinuar: () => {}, aoVoltar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof PreAprovacaoIntro> = { parameters: { fidelity: { pen: 'FEnhe' } } }
