import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Auditoria } from './Auditoria'

const meta: Meta<typeof Auditoria> = {
	title: 'Hub/Admin/A12 Auditoria',
	component: Auditoria,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Auditoria> = {
	parameters: { fidelity: { pen: 's8Vq40', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		periodo: 'Últimos 7 dias',
		contagem: '1.284 eventos no período',
		eventos: [
			{
				id: '1',
				hora: '09:51',
				tipo: 'DOCUMENTO_BAIXADO',
				titulo: 'Documento baixado',
				alvo: 'Ana Paula Santos · comprovante de residência · finalidade: enviar à Caixa',
				autor: { nome: 'Rodrigo Caldas', perfil: 'Correspondente' },
			},
			{
				id: '2',
				hora: '09:42',
				tipo: 'ACESSO_NEGADO',
				titulo: 'Tentativa de acesso negada',
				alvo: 'Página Clientes',
				autor: { nome: 'Sérgio Prado', perfil: 'Administrador de imóveis' },
			},
			{
				id: '3',
				hora: '09:14',
				tipo: 'RETORNO_CAIXA',
				titulo: 'Retorno da Caixa registrado',
				alvo: 'Processo 2026-0841 · exigência',
				autor: { nome: 'Rodrigo Caldas', perfil: 'Correspondente' },
			},
			{
				id: '4',
				hora: '08:47',
				tipo: 'DOCUMENTO_ANEXADO',
				titulo: 'Documento anexado',
				alvo: 'Thiago Souza · comprovante de residência',
				autor: { nome: 'Marina Souza', perfil: 'Corretora' },
			},
			{
				id: '5',
				hora: '08:20',
				tipo: 'TROCA_APROVADA',
				titulo: 'Troca de unidade aprovada',
				alvo: 'Carlos Henrique Lima · 302 → 610',
				autor: { nome: 'Gabriel Ferreira', perfil: 'Administrador geral' },
			},
			{
				id: '6',
				hora: '08:02',
				tipo: 'LEAD_LIBERADO',
				titulo: 'Lead liberado manualmente',
				alvo: 'Ana Paula Moreira · motivo: renda comprovada por extrato',
				autor: { nome: 'Marina Souza', perfil: 'Corretora' },
			},
			{
				id: '7',
				hora: '07:55',
				tipo: 'CORRESPONDENTE_ATRIBUIDO',
				titulo: 'Correspondente atribuído',
				alvo: 'Thiago Souza · Rodrigo Caldas (menor carga)',
				autor: { nome: 'Sistema', perfil: null },
			},
			{
				id: '8',
				hora: '07:31',
				tipo: 'NEGOCIACAO_INICIADA',
				titulo: 'Negociação iniciada',
				alvo: 'Bruna Ferraz · T4 · 903 bloqueada',
				autor: { nome: 'Diego Barros', perfil: 'Corretor' },
			},
		],
	},
}
