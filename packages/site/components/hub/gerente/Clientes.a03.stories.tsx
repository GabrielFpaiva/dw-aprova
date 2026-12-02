import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Plus, UserPlus } from 'lucide-react'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { Clientes } from './Clientes'
import { NAVBAR_DO_GERENTE } from './navbar'

const meta: Meta<typeof Clientes> = {
	title: 'Hub/Admin/A03 Clientes',
	component: Clientes,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Clientes> = {
	parameters: { fidelity: { pen: 'pfG6f', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		// O "Novo cliente" do Gerente leva à B14 desde 28/09 (`ClientesConectada`); na story, não navega.
		navbarDoPapel: {
			acao: { rotulo: 'Novo cliente', icone: UserPlus, iconeNoCelular: Plus, aoClicar: () => {} },
		},
		contagem: {
			TODOS: 342,
			EM_NEGOCIACAO: 87,
			FINANCIAMENTO: 51,
			CONTRATO_ASSINADO: 19,
			SEM_NEGOCIACAO: 185,
		},
		abaAtiva: 'TODOS',
		// o desenho do pen (pfG6f): "Filtrar" sem filtro ligado e "342 clientes"
		total: 342,
		clientes: [
			{
				id: '1',
				nome: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				corretor: 'Marina Souza',
				correspondente: 'Rodrigo Caldas',
				atualizado: 'há 2 h',
				etapa: 'FINANCIAMENTO',
			},
			{
				id: '2',
				nome: 'Carlos Henrique Lima',
				cpf: '•••.927.•••-••',
				unidade: 'Vista Norte · T1 · 302',
				corretor: 'Marina Souza',
				correspondente: 'Rodrigo Caldas',
				atualizado: 'há 5 h',
				etapa: 'NEGOCIACAO_INICIADA',
			},
			{
				id: '3',
				nome: 'Jéssica Oliveira',
				cpf: '•••.104.•••-••',
				unidade: 'Reserva do Vale · T3 · 1201',
				corretor: 'Diego Barros',
				correspondente: 'Fernanda Melo',
				atualizado: 'há 1 d',
				etapa: 'INCONFORME',
			},
			{
				id: '4',
				nome: 'Rafael Menezes',
				cpf: '•••.556.•••-••',
				unidade: 'Vista Norte · T1 · 508',
				corretor: 'Camila Rocha',
				correspondente: 'Luiz Tavares',
				atualizado: 'há 3 h',
				etapa: 'VISITA_AGENDADA',
			},
			{
				id: '5',
				nome: 'Bruna Ferraz',
				cpf: '•••.271.•••-••',
				unidade: 'Parque das Águas · T4 · 903',
				corretor: 'Diego Barros',
				correspondente: 'Fernanda Melo',
				atualizado: 'há 1 d',
				etapa: 'CONTRATO_ASSINADO',
			},
			{
				id: '6',
				nome: 'Thiago Souza',
				cpf: '•••.639.•••-••',
				unidade: 'Reserva do Vale · T2 · 411',
				corretor: 'Marina Souza',
				correspondente: 'Rodrigo Caldas',
				atualizado: 'há 20 min',
				etapa: 'UNIDADE_ESCOLHIDA',
			},
			{
				id: '7',
				nome: 'Letícia Prado',
				cpf: '•••.815.•••-••',
				unidade: 'Vista Norte · T1 · 1104',
				corretor: 'Camila Rocha',
				correspondente: null,
				atualizado: 'há 4 h',
				etapa: 'INTERESSE_RECEBIDO',
			},
			{
				id: '8',
				nome: 'Priscila Andrade',
				cpf: '•••.390.•••-••',
				unidade: null,
				corretor: 'Paulo Nunes',
				correspondente: null,
				atualizado: 'há 7 d',
				etapa: 'SEM_NEGOCIACAO',
			},
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A03} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
