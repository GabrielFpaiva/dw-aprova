import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { MeuPerfil } from './MeuPerfil'

/** Meu perfil (task 92): sem nó no pen, fora da régua de fidelidade. */
const meta: Meta<typeof MeuPerfil> = {
	title: 'Hub/Perfil/Meu perfil',
	component: MeuPerfil,
	parameters: { layout: 'fullscreen' },
}
export default meta

/** Quem entrou antes da task 92: ainda sem WhatsApp. */
export const SemWhatsapp: StoryObj<typeof MeuPerfil> = {
	args: {
		iniciais: 'RC',
		nome: 'Rodrigo Caldas',
		email: 'rodrigo@dwimoveisjp.com.br',
		papel: 'Correspondente',
		whatsapp: '',
		salvo: null,
	},
}

export const ComWhatsapp: StoryObj<typeof MeuPerfil> = {
	args: { ...SemWhatsapp.args, whatsapp: '(83) 9 9912-4477', salvo: '83999124477' },
}

/** A leitura a caminho: o esqueleto com a forma desta tela. */
export const Carregando = {
	render: () => <EstadoDaTela forma={ESQUELETO_DA_TELA.MEU_PERFIL} navbar={{ iniciais: 'RC' }} />,
}
