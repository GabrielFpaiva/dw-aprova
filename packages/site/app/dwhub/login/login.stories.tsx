import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import LoginPage from './page'

const meta: Meta<typeof LoginPage> = {
	title: 'Hub/Acesso/Login',
	component: LoginPage,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Vazio: StoryObj<typeof LoginPage> = {
	parameters: { fidelity: { pen: 'K7gs1h', kind: 'screens' } },
}
