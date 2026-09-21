import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ProcessoCaixa } from './ProcessoCaixa'

const meta: Meta<typeof ProcessoCaixa> = {
	title: 'Hub/Admin/A08 Processo Caixa',
	component: ProcessoCaixa,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const EmAnalise: StoryObj<typeof ProcessoCaixa> = {
	parameters: { fidelity: { pen: 'wv05h', kind: 'screens' } },
	args: {
		iniciaisUsuario: 'GF',
		processo: {
			titulo: 'Processo 2026-0841 · Ana Paula Santos',
			iniciais: 'AS',
			dados: 'Reserva do Vale · T2 · 704  ·  correspondente Rodrigo Caldas  ·  enviado à Caixa em 23/08',
			situacao: { rotulo: 'Em análise há 11 dias', tom: 'info' },
		},
		etapas: [
			{
				titulo: 'Documentos recebidos',
				detalhe: '19/08 · 7 arquivos anexados pela corretora',
				estado: 'feito',
			},
			{ titulo: 'Simulação Caixa', detalhe: '20/08 · parcela estimada de R$ 1.847', estado: 'feito' },
			{ titulo: 'Documentação enviada', detalhe: '23/08 · protocolo 2026-0841', estado: 'feito' },
			{ titulo: 'Em análise', detalhe: 'desde 23/08 · sem retorno há 11 dias', estado: 'atual' },
			{ titulo: 'Pendência', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Aprovado', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Contrato emitido', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Contrato assinado', detalhe: '—', estado: 'futuro' },
		],
		simulacao: {
			cadastro: 'Cadastrada em 20/08 por Rodrigo Caldas',
			valores: [
				{ rotulo: 'Valor da unidade', valor: 'R$ 342.000' },
				{ rotulo: 'Renda considerada', valor: 'R$ 6.400' },
				{ rotulo: 'Entrada', valor: 'R$ 42.000' },
				{ rotulo: 'Subsídio', valor: 'R$ 18.500' },
				{ rotulo: 'FGTS', valor: 'R$ 21.300' },
				{ rotulo: 'Valor financiado', valor: 'R$ 260.200' },
				{ rotulo: 'Prazo', valor: '360 meses' },
				{ rotulo: 'Parcela estimada', valor: 'R$ 1.847' },
			],
		},
		documentos: {
			resumo: '7 de 9 aprovados',
			itens: [
				{ id: '1', nome: 'RG e CPF', situacao: 'APROVADO' },
				{ id: '2', nome: 'Comprovante de renda', situacao: 'APROVADO' },
				{ id: '3', nome: 'Comprovante de residência', situacao: 'AGUARDANDO_REVISAO' },
				{ id: '4', nome: 'Certidão de estado civil', situacao: 'DEVOLVIDO' },
			],
		},
	},
}
