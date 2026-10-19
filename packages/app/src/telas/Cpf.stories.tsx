import type { Meta, StoryObj } from '@storybook/react-vite'
import { Cpf } from './Cpf'

const meta: Meta<typeof Cpf> = {
	title: 'Entrada/04 · CPF',
	component: Cpf,
	args: { valor: '', aoMudar: () => {}, aoContinuar: () => {}, aoVoltar: () => {}, ocupado: false },
}
export default meta

export const Vazio: StoryObj<typeof Cpf> = { parameters: { fidelity: { pen: 'cRRk4' } } }
export const ComErro: StoryObj<typeof Cpf> = {
	args: { valor: '52998224725', erro: 'Muitas tentativas. Espere alguns minutos e tente de novo.' },
	parameters: { fidelity: { pen: 'Jojj8' } },
}
export const Enviando: StoryObj<typeof Cpf> = { args: { valor: '52998224725', ocupado: true } }
