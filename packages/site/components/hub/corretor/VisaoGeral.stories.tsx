import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { VisaoGeralCorretor } from './VisaoGeral'

const meta: Meta<typeof VisaoGeralCorretor> = {
	title: 'Hub/Corretor/B01 Visão geral',
	component: VisaoGeralCorretor,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof VisaoGeralCorretor> = {
	parameters: { fidelity: { pen: 'xaHtp', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		saudacao: 'Bom dia, Marina',
		periodo: '30',
		clientes: { valor: 32, detalhe: '5 entraram nos últimos 30 dias' },
		negociacoes: { valor: 12, detalhe: '3 aguardando o banco' },
		precisaDeVoce: { valor: 6, detalhe: '2 vencendo o prazo hoje' },
		fila: [
			{
				id: '1',
				iniciais: 'AS',
				cliente: 'Ana Paula Santos',
				detalhe: 'Lead sem contato desde a captura · Reserva do Vale',
				quando: 'há 2 dias',
				selo: { tom: 'danger', rotulo: 'Contato pendente' },
				href: '/dwhub/leads',
			},
			{
				id: '2',
				iniciais: 'CL',
				cliente: 'Carlos Henrique Lima',
				detalhe: 'Interesse em T2 · 704 · aguardando seu retorno',
				quando: 'há 5 h',
				selo: { tom: 'warn', rotulo: 'Interesse novo' },
				href: '/dwhub/interesses',
			},
			{
				id: '3',
				iniciais: 'JO',
				cliente: 'Jéssica Oliveira',
				detalhe: 'Documento devolvido · comprovante ilegível',
				quando: 'há 1 dia',
				selo: { tom: 'danger', rotulo: 'Corrigir documento' },
				href: '/dwhub/clientes',
			},
			{
				id: '4',
				iniciais: 'RM',
				cliente: 'Rafael Menezes',
				detalhe: 'Visita confirmada para amanhã às 15 h · Vista Norte',
				quando: 'amanhã',
				selo: { tom: 'info', rotulo: 'Visita agendada' },
				href: '/dwhub/interesses',
			},
			{
				id: '5',
				iniciais: 'TS',
				cliente: 'Thiago Souza',
				detalhe: 'Cliente escolheu a unidade · pronto para iniciar',
				quando: 'há 20 min',
				selo: { tom: 'green', rotulo: 'Pode avançar' },
				href: '/dwhub/negociacoes/nova',
			},
			{
				id: '6',
				iniciais: 'LP',
				cliente: 'Letícia Prado',
				detalhe: 'Visita a confirmar · Reserva do Vale · T2 · 1104',
				quando: 'há 4 h',
				selo: { tom: 'warn', rotulo: 'Confirmar visita' },
				href: '/dwhub/interesses',
			},
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B01} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof VisaoGeralCorretor> = {
	args: Padrao.args,
	parameters: { movimento: true },
}
