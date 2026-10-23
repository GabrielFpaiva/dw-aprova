import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import './catalogo.css'
import { DialogoDeContato } from './DialogoDeContato'
import { Cliente } from './gerente/Cliente'
import { Padrao as A04 } from './gerente/Cliente.stories'

/** Task 29: o "Editar contato" do detalhe do cliente, sobre a A04 (task 100: bmBi8 e 72mEB no pen). */
const meta: Meta<typeof DialogoDeContato> = {
	title: 'Hub/Cliente/Editar contato',
	component: DialogoDeContato,
	parameters: { layout: 'fullscreen' },
	render: args => (
		<>
			<Cliente {...(A04.args as Parameters<typeof Cliente>[0])} aoEditarContato={() => {}} />
			<DialogoDeContato {...args} />
		</>
	),
}
export default meta

/** bmBi8 · A04.1 Editar contato, cliente cadastrado sem e-mail. */
export const SemEmail: StoryObj<typeof DialogoDeContato> = {
	parameters: { fidelity: { pen: 'bmBi8', kind: 'screens' } },
	args: { temEmail: false, subtitulo: 'Maria Souza', aoCancelar: () => {}, aoSalvar: () => {} },
}

/** 72mEB · A04.1 Editar contato, cliente que já tem e-mail. */
export const ComEmail: StoryObj<typeof DialogoDeContato> = {
	parameters: { fidelity: { pen: '72mEB', kind: 'screens' } },
	args: { ...SemEmail.args, temEmail: true },
}
