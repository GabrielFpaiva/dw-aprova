import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { AvisoEmConstrucao } from '../perfil/EmConstrucao'
import { Cliente, type ClienteProps } from './Cliente'
import { Padrao as ClienteDoAdmin } from './Cliente.stories'
import { Clientes, type ClientesProps } from './Clientes'
import { Padrao as ClientesDoAdmin } from './Clientes.a03.stories'
import { NAVBAR_DO_GERENTE } from './navbar'

const meta: Meta = {
	title: 'Hub/Gerente/D04–D05 Clientes',
	parameters: { layout: 'fullscreen' },
}
export default meta

/** D04: a A03 do Gerente — todos os clientes, só leitura, com o menu dele e sem ação. */
export const Carteira: StoryObj<typeof Clientes> = {
	parameters: { fidelity: { pen: 'yr68K', kind: 'screens' } },
	render: args => <Clientes {...args} />,
	args: {
		...(ClientesDoAdmin.args as ClientesProps),
		navbarDoPapel: { ...NAVBAR_DO_GERENTE, acao: undefined },
	},
}

/** D05: a A04 do Gerente — sem trocar corretor, sem abrir negociação, sem trocar responsável. */
export const Detalhe: StoryObj<typeof Cliente> = {
	parameters: { fidelity: { pen: 'm4HQL', kind: 'screens' } },
	render: args => <Cliente {...args} />,
	args: { ...(ClienteDoAdmin.args as ClienteProps), doGerente: true },
}

/** FZBr5: a D05 com a aba Interesses ativa, em construção (spec, "Pen"). As contagens continuam. */
export const AbaInteressesEmConstrucao: StoryObj<typeof Cliente> = {
	parameters: { fidelity: { pen: 'FZBr5', kind: 'screens' } },
	render: args => <Cliente {...args} />,
	args: {
		...(ClienteDoAdmin.args as ClienteProps),
		doGerente: true,
		abaAtiva: 'INTERESSES',
		conteudoDaAba: <AvisoEmConstrucao id="abas-do-cliente" />,
	},
}
