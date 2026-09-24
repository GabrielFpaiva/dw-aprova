import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Negociacao } from './Negociacao'

const meta: Meta<typeof Negociacao> = {
	title: 'Hub/Admin/A06 Negociação',
	component: Negociacao,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const TrocaSolicitada: StoryObj<typeof Negociacao> = {
	parameters: { fidelity: { pen: 'BPjFE', kind: 'screens' } },
	args: {
		podeCancelar: true,
		iniciaisUsuario: 'GF',
		negociacao: {
			titulo: 'Negociação #2851 · Carlos Henrique Lima',
			iniciais: 'CH',
			dados: 'Vista Norte · T1 · 302  ·  R$ 289.000  ·  iniciada em 18/08 por Marina Souza',
			situacao: 'TROCA_SOLICITADA',
		},
		etapas: [
			{ titulo: 'Interesse recebido', detalhe: '10/08', estado: 'feito' },
			{ titulo: 'Contato realizado', detalhe: '10/08', estado: 'feito' },
			{ titulo: 'Visita agendada', detalhe: '13/08 · realizada em 14/08', estado: 'feito' },
			{ titulo: 'Cliente escolheu a unidade', detalhe: '17/08', estado: 'feito' },
			{ titulo: 'Negociação iniciada', detalhe: '18/08 · unidade bloqueada', estado: 'feito' },
			{ titulo: 'Financiamento em andamento', detalhe: 'aguardando decisão da troca', estado: 'atual' },
			{ titulo: 'Contrato assinado', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Imóvel entregue', detalhe: '—', estado: 'futuro' },
		],
		solicitacao: {
			id: 's1',
			titulo: 'Troca de unidade',
			detalhe:
				'De Vista Norte · T1 · 302 para Vista Norte · T1 · 610. Pedido por Marina Souza há 3 h. Motivo: cliente quer andar mais alto.',
			aviso: 'Aprovar libera a 302 e bloqueia a 610 na mesma ação.',
			rotuloAprovar: 'Aprovar troca',
		},
		unidade: {
			href: '/dwhub/imoveis',
			dados: [
				{ rotulo: 'Empreendimento', valor: 'Vista Norte' },
				{ rotulo: 'Unidade', valor: 'T1 · 302 · 3º andar' },
				{ rotulo: 'Metragem', valor: '61 m² · 2 quartos' },
				{ rotulo: 'Bloqueada desde', valor: '18/08/2026' },
			],
		},
	},
}
