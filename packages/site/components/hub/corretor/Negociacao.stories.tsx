import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { NegociacaoDoCorretor } from './Negociacao'

const meta: Meta<typeof NegociacaoDoCorretor> = {
	title: 'Hub/Corretor/B08 Negociação',
	component: NegociacaoDoCorretor,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'P8i5D', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		cliente: { iniciais: 'AS', nome: 'Ana Paula Santos' },
		etapa: { rotulo: 'Financiamento', tom: 'info' },
		dados: 'Reserva do Vale · T2 · 704  ·  R$ 342.000  ·  negociação iniciada em 18/08',
		abaAtiva: 'JORNADA',
		contagem: { documentos: 7, visitas: 2 },
		podePedir: true,
		passos: [
			{ titulo: 'Interesse recebido', detalhe: '12/08', estado: 'feito' },
			{ titulo: 'Contato realizado', detalhe: '12/08', estado: 'feito' },
			{ titulo: 'Visita agendada', detalhe: '15/08 · realizada em 16/08', estado: 'feito' },
			{ titulo: 'Cliente escolheu a unidade', detalhe: '18/08', estado: 'feito' },
			{ titulo: 'Negociação iniciada', detalhe: '18/08 · unidade bloqueada', estado: 'feito' },
			{
				titulo: 'Financiamento em andamento',
				detalhe: 'com Rodrigo Caldas desde 23/08',
				estado: 'atual',
			},
			{ titulo: 'Contrato assinado', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Imóvel entregue', detalhe: '—', estado: 'futuro' },
		],
		financiamento: [
			{ rotulo: 'Correspondente', valor: 'Rodrigo Caldas' },
			{ rotulo: 'Situação', valor: 'Em análise na Caixa' },
			{ rotulo: 'Parcela estimada', valor: 'R$ 1.847' },
			{ rotulo: 'Entrada', valor: 'R$ 42.000' },
			{ rotulo: 'Última atualização', valor: '23/08 · há 11 dias' },
		],
		pendencia: {
			subtitulo: 'Criada por Rodrigo Caldas há 1 dia',
			texto: 'Comprovante de residência ilegível. Peça um novo ao cliente pelo WhatsApp e anexe aqui.',
		},
	},
}
