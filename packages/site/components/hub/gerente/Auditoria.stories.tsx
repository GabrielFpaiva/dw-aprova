import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { Auditoria } from './Auditoria'
import { DetalheDoEvento } from './DetalheDoEvento'
import { NAVBAR_DO_GERENTE } from './navbar'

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
		filtros: { periodo: '7', categoria: null, pessoa: null, pessoas: [], perfil: null, busca: '' },
		contagem: '1.284 eventos no período',
		eventos: [
			{
				id: '1',
				hora: '09:51',
				tipo: 'DOCUMENTO_BAIXADO',
				titulo: 'Documento baixado',
				alvo: 'Ana Paula Santos · comprovante de residência · finalidade: enviar ao banco',
				autor: { nome: 'Rodrigo Caldas', perfil: 'Correspondente' },
			},
			{
				id: '2',
				hora: '09:42',
				tipo: 'ACESSO_NEGADO',
				titulo: 'Tentativa de acesso negada',
				alvo: 'Página Clientes',
				autor: { nome: 'Sérgio Prado', perfil: 'Gerente' },
			},
			{
				id: '3',
				hora: '09:14',
				tipo: 'RETORNO_CAIXA',
				titulo: 'Conformidade registrada',
				alvo: 'Processo 2026-0841 · não está em conformidade',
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
				autor: { nome: 'Gabriel Ferreira', perfil: 'Gerente' },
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

/** A12.1 (task 28): o "Ver detalhe" da troca de unidade abre o painel à direita, com o que a trilha gravou. */
export const DetalheDoEventoAberto: StoryObj<typeof Auditoria> = {
	name: 'A12.1 · Detalhe do evento',
	parameters: { fidelity: { pen: 'Fl2H2', kind: 'screens' } },
	args: {
		...Padrao.args,
		detalhe: (
			<DetalheDoEvento
				tipo="TROCA_APROVADA"
				titulo="Troca de unidade aprovada"
				quando="20/08/2026 · 08:20"
				autor={{ nome: 'Gabriel Ferreira', perfil: 'Gerente' }}
				cliente="Carlos Henrique Lima"
				alvo="Carlos Henrique Lima · 302 → 610"
				destino={{ rotulo: 'Abrir a negociação', href: '/dwhub/negociacoes/1' }}
				pares={[
					{ rotulo: 'De', valor: '302' },
					{ rotulo: 'Para', valor: '610' },
					{ rotulo: 'Motivo', valor: 'o cliente pediu um andar mais alto' },
					{
						rotulo: 'Solicitação (id)',
						valor: '8f80bb97…',
						inteiro: '8f80bb97-0c4d-4e05-9783-e7a8d9fc4bdd',
					},
				]}
			/>
		),
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A12} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
