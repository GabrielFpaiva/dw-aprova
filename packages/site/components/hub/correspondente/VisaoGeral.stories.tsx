import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRESPONDENTE } from './conectadas/navbar'
import { VisaoGeral } from './VisaoGeral'

const meta: Meta<typeof VisaoGeral> = {
	title: 'Hub/Correspondente/C01 Visão geral',
	component: VisaoGeral,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof VisaoGeral> = {
	parameters: { fidelity: { pen: 'P4p8F', kind: 'screens' } },
	args: {
		iniciais: 'RC',
		saudacao: 'Bom dia, Rodrigo',
		total: 23,
		esperamVoce: { valor: 9, detalhe: '5 simulações, 4 envios' },
		emAnalise: { valor: 8, detalhe: 'mais antigo: 11 dias' },
		pendencias: { valor: 6, detalhe: '2 há mais de 3 dias' },
		// Com destino, como na API: sem `href` a ação vira texto apagado (o caso raro), e o pen desenha o link.
		processos: [
			{
				id: '1',
				cliente: 'Carlos Henrique Lima',
				unidade: 'Vista Norte · T1 · 302',
				protocolo: null,
				paradoHa: '2 d',
				situacao: 'SIMULAR',
				acao: 'CADASTRAR_SIMULACAO',
				href: '#',
			},
			{
				id: '2',
				cliente: 'Rafael Menezes',
				unidade: 'Vista Norte · T1 · 508',
				protocolo: null,
				paradoHa: '6 h',
				situacao: 'ENVIAR',
				acao: 'REGISTRAR_ENVIO',
				href: '#',
			},
			{
				id: '3',
				cliente: 'Jéssica Oliveira',
				unidade: 'Reserva do Vale · T3 · 1201',
				protocolo: '2026-0798',
				paradoHa: 'hoje',
				situacao: 'INCONFORME',
				acao: 'ABRIR',
				href: '#',
			},
			{
				id: '4',
				cliente: 'Ana Paula Santos',
				unidade: 'Reserva do Vale · T2 · 704',
				protocolo: '2026-0841',
				paradoHa: '11 d',
				situacao: 'EM_ANALISE',
				acao: 'REGISTRAR_CONFORMIDADE',
				href: '#',
			},
			{
				id: '5',
				cliente: 'Juliana Prado',
				unidade: 'Parque das Águas · T4 · 210',
				protocolo: '2026-0855',
				paradoHa: '2 d',
				situacao: 'SIMULADO',
				acao: 'ABRIR',
				href: '#',
			},
			{
				id: '6',
				cliente: 'Bruna Ferraz',
				unidade: 'Parque das Águas · T4 · 903',
				protocolo: '2026-0712',
				paradoHa: '1 d',
				situacao: 'AGUARDANDO_ASSINATURA',
				acao: 'ABRIR',
				href: '#',
			},
		],
	},
}

/** Task 106.5: a C01 com o painel "Pré-análises" (Nq1sM), um link por documento aguardando. */
export const ComPreAnalises: StoryObj<typeof VisaoGeral> = {
	parameters: { fidelity: { pen: 'Nq1sM', kind: 'screens' } },
	args: {
		...Padrao.args,
		preAnalises: [
			{
				clienteId: 'c1',
				cliente: 'Mariana Costa',
				haQuanto: 'há 4 dias',
				aguardando: 2,
				documentos: [
					{ id: 'd1', nome: 'Documento de identidade', href: '#' },
					{ id: 'd2', nome: 'Contracheque', href: '#' },
				],
			},
			{
				clienteId: 'c2',
				cliente: 'Felipe Andrade',
				haQuanto: 'há 2 dias',
				aguardando: 1,
				documentos: [{ id: 'd3', nome: 'Extrato bancário', href: '#' }],
			},
			{
				clienteId: 'c3',
				cliente: 'Lúcia Ferreira',
				haQuanto: 'há 1 dia',
				aguardando: 3,
				documentos: [
					{ id: 'd4', nome: 'Documento de identidade', href: '#' },
					{ id: 'd5', nome: 'Contracheque', href: '#' },
					{ id: 'd6', nome: 'Comprovante de residência', href: '#' },
				],
			},
		],
	},
}

/** Task 106.5: nenhuma pré-análise com ele (RE0lx); o painel diz isso em vez de sumir. */
export const SemPreAnalises: StoryObj<typeof VisaoGeral> = {
	parameters: { fidelity: { pen: 'RE0lx', kind: 'screens' } },
	args: { ...Padrao.args, preAnalises: [] },
}

/** Nada esperando o correspondente: a fila diz isso, em vez de ficar só no cabeçalho (anexo B, item 45). */
export const FilaVazia: StoryObj<typeof VisaoGeral> = {
	args: {
		...Padrao.args,
		total: 0,
		esperamVoce: { valor: 0, detalhe: 'nada agora' },
		emAnalise: { valor: 0, detalhe: 'nenhum processo' },
		pendencias: { valor: 0, detalhe: 'nenhuma' },
		processos: [],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.C01} navbar={{ ...NAVBAR_DO_CORRESPONDENTE, iniciais: 'RC' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof VisaoGeral> = {
	args: Padrao.args,
	parameters: { movimento: true },
}
