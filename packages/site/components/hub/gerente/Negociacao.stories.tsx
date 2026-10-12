import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { ManterVenda } from '../DialogosDaNegociacao'
import { EstadoDaTela } from '../EstadoDaTela'
import { Negociacao, type NegociacaoProps } from './Negociacao'
import { NAVBAR_DO_GERENTE } from './navbar'

const meta: Meta<typeof Negociacao> = {
	title: 'Hub/Gerente/D06 Negociação',
	component: Negociacao,
	parameters: { layout: 'fullscreen' },
}
export default meta

/** A negociação #2851 do pen, que as duas telas do Gerente mostram em etapas diferentes. */
const daNegociacao: NegociacaoProps = {
	iniciaisUsuario: 'GF',
	negociacao: {
		titulo: 'Negociação #2851 · Carlos Henrique Lima',
		iniciais: 'CH',
		dados: 'Vista Norte · T1 · 302  ·  R$ 289.000  ·  iniciada em 18/08 por Marina Souza',
		situacao: 'FINANCIAMENTO',
	},
	etapas: [],
	unidade: {
		href: '/dwhub/imoveis',
		dados: [
			{ rotulo: 'Empreendimento', valor: 'Vista Norte' },
			{ rotulo: 'Unidade', valor: 'T1 · 302 · 3º andar' },
			{ rotulo: 'Metragem', valor: '61 m² · 2 quartos' },
			{ rotulo: 'Bloqueada desde', valor: '18/08/2026' },
		],
	},
}
const passos: NegociacaoProps['etapas'] = [
	{ titulo: 'Interesse recebido', detalhe: '10/08', estado: 'feito' },
	{ titulo: 'Contato realizado', detalhe: '10/08', estado: 'feito' },
	{ titulo: 'Visita agendada', detalhe: '13/08 · realizada em 14/08', estado: 'feito' },
	{ titulo: 'Cliente escolheu a unidade', detalhe: '17/08', estado: 'feito' },
	{ titulo: 'Negociação iniciada', detalhe: '18/08 · unidade bloqueada', estado: 'feito' },
]

/** D06: contrato assinado e o aviso de desistência já chegou — o único caso em que o Gerente cancela. */
export const ContratoAssinado: StoryObj<typeof Negociacao> = {
	parameters: { fidelity: { pen: 'xU4S6', kind: 'screens' } },
	args: {
		...daNegociacao,
		podeCancelar: true,
		// task 35: o aviso pendente e o "Manter venda" ao lado do "Cancelar"
		podeManter: true,
		avisoDeDesistencia:
			'Marina Souza avisou em 22/09 que o cliente quer desistir: as parcelas não cabem mais no orçamento.',
		negociacao: { ...daNegociacao.negociacao, situacao: 'CONTRATO_ASSINADO' },
		etapas: [
			...passos,
			{ titulo: 'Financiamento em andamento', detalhe: '12/09 · em conformidade', estado: 'feito' },
			{
				titulo: 'Contrato assinado',
				detalhe: '22/09 · cliente quer desistir, avisou Marina Souza',
				estado: 'atual',
			},
			{ titulo: 'Imóvel entregue', detalhe: '—', estado: 'futuro' },
		],
	},
}

/** D06.2 (task 35): o diálogo "Manter a venda" aberto sobre a D06, com o combinado escrito. */
export const ManterAVenda: StoryObj<typeof Negociacao> = {
	parameters: { fidelity: { pen: 'H1ikZ', kind: 'screens' } },
	args: {
		...(ContratoAssinado.args as NegociacaoProps),
		sobreposicao: (
			<ManterVenda
				subtitulo="Carlos Henrique Lima · Vista Norte · T1 · 302"
				motivo="Renegociamos a entrada; o cliente segue com a compra."
			/>
		),
	},
}

/**
 * Task 70: o contrato assinado com a venda congelada. Fora do pen, que ainda não desenha o painel
 * "Venda"; por isso sem `fidelity`, e a D06 acima segue medida sem ele.
 */
export const ComVenda: StoryObj<typeof Negociacao> = {
	args: {
		...ContratoAssinado.args,
		venda: [
			{ rotulo: 'VGV', valor: 'R$ 289.000' },
			{ rotulo: 'Contrato assinado em', valor: '22/09/2026' },
			{ rotulo: 'Comissão', valor: 'R$ 14.450 · 5% do VGV' },
		],
	},
}

/** D06.1: em qualquer outra etapa a negociação é do corretor; o Gerente só lê. */
export const SoLeitura: StoryObj<typeof Negociacao> = {
	parameters: { fidelity: { pen: 'R3Y4K', kind: 'screens' } },
	args: {
		...daNegociacao,
		podeCancelar: false,
		negociacao: { ...daNegociacao.negociacao, situacao: 'FINANCIAMENTO' },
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

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A06} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
