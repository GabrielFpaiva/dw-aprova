import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Cliente, type ClienteProps } from '../admin/Cliente'
import { Padrao as ClienteDoAdmin } from '../admin/Cliente.stories'
import { Clientes, type ClientesProps } from '../admin/Clientes'
import { Padrao as ClientesDoAdmin } from '../admin/Clientes.stories'
import { NAVBAR_DO_DONO } from './navbar'

const meta: Meta = {
	title: 'Hub/Dono/D04–D05 Clientes',
	parameters: { layout: 'fullscreen' },
}
export default meta

/** D04: a A03 do Dono — todos os clientes, só leitura, com o menu dele e sem ação. */
export const Carteira: StoryObj<typeof Clientes> = {
	parameters: { fidelity: { pen: 'yr68K', kind: 'screens' } },
	render: args => <Clientes {...args} />,
	args: { ...(ClientesDoAdmin.args as ClientesProps), navbarDoPapel: { ...NAVBAR_DO_DONO, acao: undefined } },
}

/** D05: a A04 do Dono — sem trocar corretor, sem abrir negociação, sem trocar responsável. */
export const Detalhe: StoryObj<typeof Cliente> = {
	parameters: { fidelity: { pen: 'm4HQL', kind: 'screens' } },
	render: args => <Cliente {...args} />,
	args: { ...(ClienteDoAdmin.args as ClienteProps), doDono: true },
}
