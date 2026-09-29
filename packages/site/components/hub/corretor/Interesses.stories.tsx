import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { Interesses, type InteressesProps } from './Interesses'

const meta: Meta<typeof Interesses> = {
	title: 'Hub/Corretor/B05 Interesses',
	component: Interesses,
	parameters: { layout: 'fullscreen' },
}
export default meta

const FILA: InteressesProps = {
	iniciais: 'MS',
	subtitulo: '4 novos · marcar interesse não bloqueia a unidade',
	encerrados: false,
	interesses: [
		{
			id: '1',
			iniciais: 'LP',
			cliente: 'Letícia Prado',
			unidade: 'Vista Norte · T1 · 1104 · 61 m² · R$ 281.000',
			quando: 'há 4 h',
			situacao: 'AGUARDANDO_CONTATO',
			acoes: [
				{ id: 'AGENDAR', rotulo: 'Agendar visita' },
				{ id: 'ATENDER', rotulo: 'Atender' },
			],
		},
		{
			id: '2',
			iniciais: 'TS',
			cliente: 'Thiago Souza',
			unidade: 'Reserva do Vale · T2 · 411 · 76 m² · R$ 334.000',
			quando: 'há 20 min',
			situacao: 'CLIENTE_ESCOLHEU',
			acoes: [{ id: 'INICIAR_NEGOCIACAO', rotulo: 'Iniciar negociação', tom: 'green' }],
		},
		{
			id: '3',
			iniciais: 'CL',
			cliente: 'Carlos Henrique Lima',
			unidade: 'Vista Norte · T1 · 302 · 61 m² · R$ 289.000',
			quando: 'há 5 h',
			situacao: 'CONTATO_FEITO',
			acoes: [
				{ id: 'AGENDAR', rotulo: 'Agendar visita' },
				{ id: 'ATENDER', rotulo: 'Atender' },
			],
		},
		{
			id: '4',
			iniciais: 'RA',
			cliente: 'Ricardo Alencar',
			unidade: 'Parque das Águas · T4 · 507 · 88 m² · R$ 361.000',
			quando: 'há 1 d',
			situacao: 'VISITA_MARCADA',
			acoes: [
				{ id: 'REAGENDAR', rotulo: 'Reagendar' },
				{ id: 'CANCELAR', rotulo: 'Cancelar', tom: 'danger' },
			],
		},
		{
			id: '5',
			iniciais: 'VC',
			cliente: 'Vanessa Cordeiro',
			unidade: 'Reserva do Vale · T3 · 802 · 101 m² · R$ 408.000',
			quando: 'há 2 d',
			situacao: 'AGUARDANDO_CONTATO',
			acoes: [
				{ id: 'AGENDAR', rotulo: 'Agendar visita' },
				{ id: 'ATENDER', rotulo: 'Atender' },
			],
		},
	],
}

export const Padrao: StoryObj<typeof Interesses> = {
	parameters: { fidelity: { pen: 'ywYcV', kind: 'screens' } },
	args: FILA,
}

/** B06 · agendar visita, por cima da mesma fila. */
export const Agendando: StoryObj<typeof Interesses> = {
	parameters: { fidelity: { pen: 'sM7kR', kind: 'screens' } },
	args: {
		...FILA,
		visita: {
			modo: 'AGENDAR',
			titulo: 'Agendar visita',
			detalhe: 'Letícia Prado · Vista Norte · T1 · 1104',
			data: '05/09/2026',
			hora: '15:00',
			local: 'Estande de vendas · Av. Epitácio Pessoa, 2144',
			texto: '',
		},
	},
}

/** B11 · reagendar a visita marcada. */
export const Reagendando: StoryObj<typeof Interesses> = {
	parameters: { fidelity: { pen: 'KEwwl', kind: 'screens' } },
	args: {
		...FILA,
		visita: {
			modo: 'REAGENDAR',
			titulo: 'Visita de Ricardo Alencar',
			detalhe: 'Sexta, 05/09 às 16:00 · Parque das Águas · T4 · 507',
			data: '08/09/2026',
			hora: '10:30',
			texto: 'Conflito de agenda do corretor.',
		},
	},
}

/** B13 · a mesma B11 com a outra opção marcada. */
export const Cancelando: StoryObj<typeof Interesses> = {
	parameters: { fidelity: { pen: 'jPMvw', kind: 'screens' } },
	args: {
		...FILA,
		visita: {
			modo: 'CANCELAR',
			titulo: 'Visita de Ricardo Alencar',
			detalhe: 'Sexta, 05/09 às 16:00 · Parque das Águas · T4 · 507',
			data: '08/09/2026',
			hora: '10:30',
			texto: 'Conflito de agenda do corretor.',
		},
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B11} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}
