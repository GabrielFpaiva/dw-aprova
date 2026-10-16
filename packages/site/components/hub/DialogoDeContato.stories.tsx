import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import './catalogo.css'
import { DialogoDeContato } from './DialogoDeContato'

/** Task 29: o "Editar contato" do detalhe do cliente. Fora da régua até o nó entrar no pen. */
const meta: Meta<typeof DialogoDeContato> = {
	title: 'Hub/Cliente/Editar contato',
	component: DialogoDeContato,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const SemEmail: StoryObj<typeof DialogoDeContato> = {
	args: { temEmail: false, subtitulo: 'Maria Souza', aoCancelar: () => {}, aoSalvar: () => {} },
}

export const ComEmail: StoryObj<typeof DialogoDeContato> = {
	args: { ...SemEmail.args, temEmail: true },
}
