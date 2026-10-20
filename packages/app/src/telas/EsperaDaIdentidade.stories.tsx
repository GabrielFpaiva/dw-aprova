import type { Meta, StoryObj } from '@storybook/react-vite'
import { EsperaDaIdentidade } from './EsperaDaIdentidade'

const meta: Meta<typeof EsperaDaIdentidade> = {
	title: 'Identidade/04E · Espera',
	component: EsperaDaIdentidade,
	args: { aoVerImoveis: () => {}, aoVoltar: () => {} },
}
export default meta

export const Confirmando: StoryObj<typeof EsperaDaIdentidade> = { parameters: { fidelity: { pen: 'xfsxh' } } }
export const Demorou: StoryObj<typeof EsperaDaIdentidade> = {
	args: { demorou: true },
	parameters: { fidelity: { pen: 'u3Utw' } },
}
