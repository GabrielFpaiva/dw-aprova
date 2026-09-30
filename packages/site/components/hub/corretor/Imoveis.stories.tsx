import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { ImoveisDoCorretor, ImoveisSemEmpreendimento } from './Imoveis'

const meta: Meta<typeof ImoveisDoCorretor> = {
	title: 'Hub/Corretor/B10 Imóveis',
	component: ImoveisDoCorretor,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof ImoveisDoCorretor> = {
	parameters: { fidelity: { pen: 'wcGVg', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		aoIniciarNegociacao: () => {},
		subtitulo: '123 unidades disponíveis · consulta apenas, o estoque é do Gerente',
		empreendimento: 'Reserva do Vale',
		abaAtiva: 'DISPONIVEL',
		busca: '',
		contagem: { DISPONIVEL: 40, EM_NEGOCIACAO: 18, RESERVADA: 7, VENDIDA: 30 },
		unidades: [
			{
				id: '1',
				unidade: 'T2 · 411',
				detalhe: '4º andar · 3 quartos · 76 m²',
				valor: 'R$ 334.000',
				estado: 'DISPONIVEL',
				acao: 'Registrar interesse',
			},
			{
				id: '2',
				unidade: 'T1 · 205',
				detalhe: '2º andar · 2 quartos · 58 m²',
				valor: 'R$ 268.000',
				estado: 'DISPONIVEL',
				acao: 'Registrar interesse',
			},
			{
				id: '3',
				unidade: 'T3 · 1104',
				detalhe: '11º andar · 4 quartos · 104 m²',
				valor: 'R$ 419.000',
				estado: 'DISPONIVEL',
				acao: 'Registrar interesse',
			},
			{
				id: '4',
				unidade: 'T2 · 704',
				detalhe: '7º andar · 3 quartos · 78 m²',
				valor: 'R$ 342.000',
				estado: 'EM_NEGOCIACAO',
				acao: 'Ver detalhes',
			},
			{
				id: '5',
				unidade: 'T1 · 806',
				detalhe: '8º andar · 2 quartos · 61 m²',
				valor: 'R$ 281.000',
				estado: 'RESERVADA',
				acao: 'Ver detalhes',
			},
			{
				id: '6',
				unidade: 'T3 · 1201',
				detalhe: '12º andar · 4 quartos · 104 m²',
				valor: 'R$ 415.000',
				estado: 'BLOQUEADA',
				acao: 'Ver detalhes',
			},
		],
	},
}

/** Estoque sem empreendimento: a tela diz isso em vez de ficar no esqueleto. */
export const SemEmpreendimento: StoryObj<typeof ImoveisDoCorretor> = {
	render: () => <ImoveisSemEmpreendimento iniciais="MS" />,
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B10} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}
