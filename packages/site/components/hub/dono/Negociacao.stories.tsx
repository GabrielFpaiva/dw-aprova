import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Negociacao, type NegociacaoProps } from '../admin/Negociacao'
import { TrocaSolicitada } from '../admin/Negociacao.stories'

const meta: Meta<typeof Negociacao> = {
	title: 'Hub/Dono/D06 Negociação',
	component: Negociacao,
	parameters: { layout: 'fullscreen' },
}
export default meta

const doAdmin = TrocaSolicitada.args as NegociacaoProps
const passos = doAdmin.etapas.slice(0, 5)

/** D06: contrato assinado e o aviso de desistência já chegou — o único caso em que o Dono cancela. */
export const ContratoAssinado: StoryObj<typeof Negociacao> = {
	parameters: { fidelity: { pen: 'xU4S6', kind: 'screens' } },
	args: {
		...doAdmin,
		doDono: true,
		podeCancelar: true,
		solicitacao: null,
		negociacao: { ...doAdmin.negociacao, situacao: 'CONTRATO_ASSINADO' },
		etapas: [
			...passos,
			{ titulo: 'Financiamento em andamento', detalhe: '12/09 · aprovado pela Caixa', estado: 'feito' },
			{
				titulo: 'Contrato assinado',
				detalhe: '22/09 · cliente quer desistir, avisou Marina Souza',
				estado: 'atual',
			},
			{ titulo: 'Imóvel entregue', detalhe: '—', estado: 'futuro' },
		],
	},
}

/** D06.1: em qualquer outra etapa a negociação é do corretor; o Dono só lê. */
export const SoLeitura: StoryObj<typeof Negociacao> = {
	parameters: { fidelity: { pen: 'R3Y4K', kind: 'screens' } },
	args: {
		...doAdmin,
		doDono: true,
		podeCancelar: false,
		solicitacao: null,
		negociacao: { ...doAdmin.negociacao, situacao: 'FINANCIAMENTO' },
		etapas: [
			...passos,
			{
				titulo: 'Financiamento em andamento',
				detalhe: 'processo com a correspondente Fernanda Melo',
				estado: 'atual',
			},
			{ titulo: 'Contrato assinado', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Imóvel entregue', detalhe: '—', estado: 'futuro' },
		],
	},
}
