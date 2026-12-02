import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Calculator, Plus } from 'lucide-react'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { Financiamentos } from './Financiamentos'
import { NAVBAR_DO_GERENTE } from './navbar'

const meta: Meta<typeof Financiamentos> = {
	title: 'Hub/Admin/A07 Financiamentos',
	component: Financiamentos,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Financiamentos> = {
	parameters: { fidelity: { pen: 's1u8HC', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		// O verde da tela do correspondente; no produto, abre o diálogo da nova simulação.
		navbarDoPapel: {
			acao: { rotulo: 'Nova simulação', icone: Calculator, iconeNoCelular: Plus, aoClicar: () => {} },
		},
		ativos: { valor: 51, detalhe: 'Média de 19 dias em análise' },
		pendencias: { valor: 8, detalhe: '3 com o corretor' },
		aprovadosNoMes: { valor: 6, detalhe: '2 contratos assinados' },
		contagem: {
			TODOS: 51,
			DOCUMENTOS: 4,
			SIMULACAO: 7,
			ENVIADO: 9,
			ASSINATURA: 3,
			EM_ANALISE: 15,
			INCONFORME: 8,
		},
		abaAtiva: 'TODOS',
		// o desenho do pen (s1u8HC): busca e "51 processos"
		total: 51,
		processos: [
			{
				id: '1',
				cliente: 'Ana Paula Santos',
				unidade: 'Reserva do Vale · T2 · 704',
				correspondente: 'Rodrigo Caldas',
				protocolo: '2026-0841',
				paradoHa: '11 d',
				etapa: 'EM_ANALISE',
			},
			{
				id: '2',
				cliente: 'Jéssica Oliveira',
				unidade: 'Reserva do Vale · T3 · 1201',
				correspondente: 'Fernanda Melo',
				protocolo: '2026-0798',
				paradoHa: '2 d',
				etapa: 'INCONFORME',
			},
			{
				id: '3',
				cliente: 'Rafael Menezes',
				unidade: 'Vista Norte · T1 · 508',
				correspondente: 'Luiz Tavares',
				protocolo: null,
				paradoHa: '6 h',
				etapa: 'DOCUMENTOS_RECEBIDOS',
			},
			{
				id: '4',
				cliente: 'Bruna Ferraz',
				unidade: 'Parque das Águas · T4 · 903',
				correspondente: 'Fernanda Melo',
				protocolo: '2026-0712',
				paradoHa: '1 d',
				etapa: 'AGUARDANDO_ASSINATURA',
			},
			{
				id: '5',
				cliente: 'Juliana Prado',
				unidade: 'Parque das Águas · T4 · 210',
				correspondente: 'Luiz Tavares',
				protocolo: '2026-0855',
				paradoHa: '2 d',
				etapa: 'SIMULACAO',
			},
			{
				id: '6',
				cliente: 'Carlos Henrique Lima',
				unidade: 'Vista Norte · T1 · 302',
				correspondente: 'Rodrigo Caldas',
				protocolo: null,
				paradoHa: '5 h',
				etapa: 'AGUARDANDO_TROCA',
			},
		],
	},
}

/** 125-A: a busca ligada, com o "Limpar tudo" e o "1 de 51 processos". Fora do pen e da régua. */
export const ComBusca: StoryObj<typeof Financiamentos> = {
	args: {
		...Padrao.args,
		busca: '0841',
		total: 1,
		processos: (Padrao.args?.processos ?? []).slice(0, 1),
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A07} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
