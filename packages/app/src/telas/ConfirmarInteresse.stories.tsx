import type { Meta, StoryObj } from '@storybook/react-vite'
import { ConfirmarInteresse } from './ConfirmarInteresse'

const meta: Meta<typeof ConfirmarInteresse> = {
	title: 'Explorar/17 · Confirmar interesse',
	component: ConfirmarInteresse,
	args: {
		preferencia: 'INTERMEDIARIO',
		aoEscolher: () => {},
		aoEnviar: () => {},
		aoDesistir: () => {},
		ocupado: false,
		aoVoltarAosImoveis: () => {},
	},
	// O véu cobre a tela inteira, a barra de status também, como no pen. O pen o desenha sobre nada, que a régua lê
	// como branco: a story põe o diálogo sobre branco (no app ele fica sobre o `bg-warm` da página).
	parameters: { quadro: false },
	decorators: [
		Story => (
			<div className="h-211 w-97.5 bg-surface">
				<Story />
			</div>
		),
	],
}
export default meta

export const Padrao: StoryObj<typeof ConfirmarInteresse> = { parameters: { fidelity: { pen: 'Yhmcp' } } }
export const SemEscolha: StoryObj<typeof ConfirmarInteresse> = {
	args: { preferencia: null, erro: 'Escolha o andar que você prefere.' },
}
export const Enviando: StoryObj<typeof ConfirmarInteresse> = { args: { ocupado: true } }
export const ComErro: StoryObj<typeof ConfirmarInteresse> = {
	args: { erro: 'Sem conexão. Confira a internet e tente de novo.' },
}
export const Enviado: StoryObj<typeof ConfirmarInteresse> = {
	args: { enviado: 'A equipe da DW vai entrar em contato com você.' },
}
/** A pré-pergunta do aviso de visita (task 31), uma vez, depois do interesse enviado. */
export const PedidoDoAviso: StoryObj<typeof ConfirmarInteresse> = {
	args: {
		enviado: 'A equipe da DW vai entrar em contato com você.',
		aviso: { aoQuerer: () => {}, aoRecusar: () => {} },
	},
	parameters: { fidelity: { pen: 't31Avs' } },
}
export const JaRegistrado: StoryObj<typeof ConfirmarInteresse> = {
	args: { enviado: 'Você já mandou interesse neste imóvel. A equipe da DW vai falar com você.' },
}
