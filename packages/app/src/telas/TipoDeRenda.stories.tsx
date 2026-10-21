import type { Meta, StoryObj } from '@storybook/react-vite'
import { TipoDeRenda } from './TipoDeRenda'

const meta: Meta<typeof TipoDeRenda> = {
	title: 'Pré-aprovação/05B · Tipo de renda',
	component: TipoDeRenda,
	args: { aoEscolher: () => {}, aoVoltar: () => {} },
}
export default meta

/** O estado civil já escolhido (task 106, D-11): o campo do pen, com "Solteiro(a)". */
export const Padrao: StoryObj<typeof TipoDeRenda> = {
	parameters: { fidelity: { pen: 't72xN7' } },
	args: { estadoCivil: { valor: 'SOLTEIRO', aoMudar: () => {} } },
}
/** Com a chave na jornada e sem escolha: o campo diz "Escolha", e as três opções esperam por ele. */
export const SemEstadoCivil: StoryObj<typeof TipoDeRenda> = {
	args: { estadoCivil: { valor: null, aoMudar: () => {} } },
}
/** A API de antes, sem a chave: a 05B sem o campo. */
export const SemOCampo: StoryObj<typeof TipoDeRenda> = {}
export const Gravando: StoryObj<typeof TipoDeRenda> = {
	args: { ocupado: 'FORMAL', estadoCivil: { valor: 'CASADO', aoMudar: () => {}, ocupado: true } },
}
export const ComErro: StoryObj<typeof TipoDeRenda> = {
	args: {
		erro: 'Sem conexão. Confira a internet e tente de novo.',
		estadoCivil: { valor: 'CASADO', aoMudar: () => {} },
	},
}
