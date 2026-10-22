import type { Meta, StoryObj } from '@storybook/react-vite'
import { Consentimento } from './Consentimento'

const meta: Meta<typeof Consentimento> = {
	title: 'Entrada/03 · Consentimento',
	component: Consentimento,
	args: {
		aoAutorizar: () => {},
		aoVoltar: () => {},
		urlDosTermos: 'https://dwimoveisjp.com.br/termos',
	},
}
export default meta

export const Padrao: StoryObj<typeof Consentimento> = { parameters: { fidelity: { pen: 'oG4QT' } } }
export const TermosMudaram: StoryObj<typeof Consentimento> = {
	args: { aviso: 'Os termos mudaram. Leia e autorize de novo para continuar.' },
	parameters: { fidelity: { pen: 'q8S1BS' } },
}
