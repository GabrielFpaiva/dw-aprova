import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { AREAS_DO_GERENTE } from '../Navbar'
import { EmConstrucao, ListaDoQueFalta } from './EmConstrucao'

const navbar = { iniciais: 'GF', areas: AREAS_DO_GERENTE }

/**
 * O item que o pen (DzIRS e E5xGb) cita, como dado fixo: a pendência saiu da lista quando o
 * convite foi entregue, e a story continua medindo contra o mesmo desenho.
 */
const PENDENCIA_DO_PEN = {
	id: 'convidar-usuario',
	titulo: 'Convidar usuário',
	telas: ['D03'],
	falta: 'A tela de convite (62 do mapa) e o reenvio. A API já tem ConvidarUsuario; o front só tem o aceite.',
	task: null,
}

const meta: Meta<typeof EmConstrucao> = {
	title: 'Hub/Perfil/G06 Ainda não implementado',
	component: EmConstrucao,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Producao: StoryObj<typeof EmConstrucao> = {
	parameters: { fidelity: { pen: 'DzIRS', kind: 'screens' } },
	args: {
		navbar,
		pendencia: PENDENCIA_DO_PEN,
		idPedido: 'convidar-usuario',
		producao: true,
	},
}

export const PreviaSemTask: StoryObj<typeof EmConstrucao> = {
	parameters: { fidelity: { pen: 'E5xGb', kind: 'screens' } },
	args: { ...Producao.args, producao: false },
}

/** Review Focus 1: id que não existe não quebra a tela. */
export const IdDesconhecido: StoryObj<typeof EmConstrucao> = {
	args: { ...Producao.args, pendencia: null, idPedido: 'xyz', producao: false },
}

/**
 * As 5 linhas do pen (wJTBY: 3 sem task e 2 com), como dado fixo: a lista de verdade está vazia desde a
 * task 101, e o cabeçalho do pen conta 27 itens, 19 sem task.
 */
const LINHAS_DO_PEN = [
	{
		id: 'abas-da-negociacao',
		titulo: 'Abas da negociação',
		telas: ['B08'],
		falta: 'O conteúdo das abas Documentos, Financiamento, Visitas e Histórico, e as contagens.',
		task: null,
	},
	{
		id: 'agendar-visita-pela-barra',
		titulo: 'Agendar visita pela barra',
		telas: ['B05'],
		falta: 'Escolher o interesse antes; o agendamento já existe na linha de cada interesse.',
		task: null,
		talvezRemover: true as const,
	},
	{
		id: 'busca-global',
		titulo: 'Busca global',
		telas: ['todas'],
		falta: 'A tela G01: resultados agrupados por cliente, CPF e unidade.',
		task: null,
	},
	{
		id: 'abas-do-cliente',
		titulo: 'Abas do cliente',
		telas: ['D05', 'B16'],
		falta: 'O conteúdo das abas Interesses, Documentos, Negociação, Financiamento, Visitas e Histórico.',
		task: '86e3dbq00',
	},
	{
		id: 'busca-nas-listas',
		titulo: 'Busca nas listas',
		telas: ['D04', 'A03', 'D03', 'A07', 'A10'],
		falta: 'Filtrar a lista pelo texto digitado.',
		task: '86e3dbq8w',
	},
]

export const Lista: StoryObj<typeof ListaDoQueFalta> = {
	render: () => <ListaDoQueFalta navbar={navbar} itens={LINHAS_DO_PEN} total={27} semTask={19} />,
	parameters: { fidelity: { pen: 'wJTBY', kind: 'screens' } },
}
