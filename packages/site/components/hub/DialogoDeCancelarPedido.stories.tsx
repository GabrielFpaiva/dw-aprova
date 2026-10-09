import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import './catalogo.css'
import { DialogoDeCancelarPedido } from './DialogoDeCancelarPedido'

/** Task 97: a confirmação do "Cancelar pedido". Fora da régua: o pen não tem este diálogo. */
const meta: Meta<typeof DialogoDeCancelarPedido> = {
	title: 'Hub/Documentos/Cancelar pedido',
	component: DialogoDeCancelarPedido,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof DialogoDeCancelarPedido> = {
	args: { nome: 'Declaração do empregador', aoVoltar: () => {}, aoConfirmar: () => {} },
}

export const ComErro: StoryObj<typeof DialogoDeCancelarPedido> = {
	args: { ...Padrao.args, erro: 'Não foi possível cancelar agora. Tente de novo.' },
}
