import type { Meta, StoryObj } from '@storybook/react-vite'
import { type ExclusaoDaConta, Perfil } from './Perfil'

const SEM_PEDIDO: ExclusaoDaConta = {
	pedido: null,
	confirmando: false,
	excluindo: false,
	erro: null,
	aoPedir: () => {},
	aoCancelar: () => {},
	aoConfirmar: () => {},
}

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
		exclusao: SEM_PEDIDO,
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

export const ConfirmandoAExclusao: StoryObj<typeof Perfil> = {
	args: { exclusao: { ...SEM_PEDIDO, confirmando: true } },
}
export const ExclusaoEmAnalise: StoryObj<typeof Perfil> = {
	args: { exclusao: { ...SEM_PEDIDO, pedido: { situacao: 'EM_ANALISE' } } },
}
