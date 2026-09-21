import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Negociacoes } from './Negociacoes'

const meta: Meta<typeof Negociacoes> = {
	title: 'Hub/Admin/A05 Negociações',
	component: Negociacoes,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Negociacoes> = {
	parameters: { fidelity: { pen: 'X7RdJC', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		filtroEmpreendimento: 'Todos os empreendimentos',
		contagem: { ATIVAS: 87, AGUARDANDO_DECISAO: 5, CONCLUIDAS: 19, CANCELADAS: 6 },
		abaAtiva: 'ATIVAS',
		negociacoes: [
			{
				id: '1',
				cliente: 'Ana Paula Santos',
				unidade: 'Reserva do Vale · T2 · 704',
				corretor: 'Marina Souza',
				valor: 'R$ 342.000',
				atualizado: 'há 2 h',
				situacao: 'FINANCIAMENTO',
			},
			{
				id: '2',
				cliente: 'Carlos Henrique Lima',
				unidade: 'Vista Norte · T1 · 302',
				corretor: 'Marina Souza',
				valor: 'R$ 289.000',
				atualizado: 'há 5 h',
				situacao: 'TROCA_SOLICITADA',
			},
			{
				id: '3',
				cliente: 'Jéssica Oliveira',
				unidade: 'Reserva do Vale · T3 · 1201',
				corretor: 'Diego Barros',
				valor: 'R$ 415.000',
				atualizado: 'há 1 d',
				situacao: 'PENDENCIA_CAIXA',
			},
			{
				id: '4',
				cliente: 'Rafael Menezes',
				unidade: 'Vista Norte · T1 · 508',
				corretor: 'Camila Rocha',
				valor: 'R$ 296.000',
				atualizado: 'há 3 h',
				situacao: 'DOCUMENTOS',
			},
			{
				id: '5',
				cliente: 'Bruna Ferraz',
				unidade: 'Parque das Águas · T4 · 903',
				corretor: 'Diego Barros',
				valor: 'R$ 378.000',
				atualizado: 'há 1 d',
				situacao: 'CONTRATO_ASSINADO',
			},
			{
				id: '6',
				cliente: 'Thiago Souza',
				unidade: 'Reserva do Vale · T2 · 411',
				corretor: 'Marina Souza',
				valor: 'R$ 334.000',
				atualizado: 'há 20 min',
				situacao: 'INICIADA',
			},
			{
				id: '7',
				cliente: 'Juliana Prado',
				unidade: 'Parque das Águas · T4 · 210',
				corretor: 'Camila Rocha',
				valor: 'R$ 352.000',
				atualizado: 'há 2 d',
				situacao: 'SIMULACAO_CAIXA',
			},
		],
	},
}
