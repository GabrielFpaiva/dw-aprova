import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { CartaoDePreAprovacoes } from './CartaoDePreAprovacoes'
import './catalogo.css'

/** O cartão das pré-aprovações (task 29, frente 4) na Visão geral do corretor e do Gerente (`TFrcJ`). */
const meta: Meta<typeof CartaoDePreAprovacoes> = {
	title: 'Hub/Visão geral/Cartão das pré-aprovações',
	component: CartaoDePreAprovacoes,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof CartaoDePreAprovacoes> = {
	parameters: { fidelity: { pen: 'TFrcJ', kind: 'screens' } },
	args: { quantidade: 3 },
}
