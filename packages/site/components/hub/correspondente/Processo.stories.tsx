import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Processo } from './Processo'

const meta: Meta<typeof Processo> = {
	title: 'Hub/Correspondente/C02 Processo Caixa',
	component: Processo,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Processo> = {
	parameters: { fidelity: { pen: 'D9JHcC', kind: 'screens' } },
	args: {
		iniciaisUsuario: 'RC',
		processo: {
			titulo: 'Ana Paula Santos · 2026-0841',
			iniciais: 'AS',
			situacao: { rotulo: 'Em análise há 11 dias', tom: 'info' },
			dados:
				'Reserva do Vale · T2 · 704  ·  corretora Marina Souza  ·  contato com o cliente é sempre por ela',
		},
		// O pen desenha as quatro ações e o "Avançar etapa" ligado; a API só liga o que a etapa admite.
		acoes: [
			'REGISTRAR_RETORNO',
			'CADASTRAR_SIMULACAO',
			'CRIAR_PENDENCIA',
			'REGISTRAR_ENVIO',
			'AVANCAR_ETAPA',
		],
		contagem: { documentos: 9, simulacoes: 2, retornos: 3 },
		abaAtiva: 'ETAPAS',
		etapas: [
			{
				titulo: 'Documentos recebidos',
				detalhe: '19/08 · 7 arquivos anexados por Marina Souza',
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
		retornos: [
			{
				id: '1',
				tipo: 'APROVACAO',
				titulo: 'Documentação recebida pela Caixa',
				detalhe: '23/08 · protocolo confirmado',
			},
			{
				id: '2',
				tipo: 'EXIGENCIA',
				titulo: 'Exigência de renda atualizada',
				detalhe: '14/08 · resolvida em 19/08',
			},
		],
		documentos: [],
		simulacoes: [],
		hrefs: { retorno: '#', simulacao: '#', pendencia: '#' },
	},
}
