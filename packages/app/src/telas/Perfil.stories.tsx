import type { Meta, StoryObj } from '@storybook/react-vite'
import { Perfil } from './Perfil'

const meta: Meta<typeof Perfil> = {
	title: 'Compra/22 · Perfil',
	component: Perfil,
	args: {
		dados: {
			nome: 'Maria de Souza Lima',
			cpfMascarado: '***.456.789-**',
			email: 'maria@email.com',
			telefone: '(83) 9 9999-0000',
			renda: { tipo: 'INFORMAL', valorMensalCentavos: null },
		},
		aoIr: () => {},
		aoAbrirDocumentos: () => {},
		aoSair: () => {},
		saindo: false,
	},
	/** A barra de status do quadro é pintada com o topo, como no pen. */
	parameters: { fundoDaBarraDeStatus: 'bg-navy-soft' },
}
export default meta

export const Padrao: StoryObj<typeof Perfil> = { parameters: { fidelity: { pen: 'zi0KG' } } }

/** Quem entra pelo app só informou CPF e e-mail: o resto some. */
export const SoComCpf: StoryObj<typeof Perfil> = {
	args: {
		dados: {
			nome: null,
			cpfMascarado: '***.456.789-**',
			email: 'maria@email.com',
			telefone: null,
			renda: null,
		},
	},
}

export const Saindo: StoryObj<typeof Perfil> = { args: { saindo: true } }
export const Carregando: StoryObj<typeof Perfil> = { args: { dados: undefined } }
