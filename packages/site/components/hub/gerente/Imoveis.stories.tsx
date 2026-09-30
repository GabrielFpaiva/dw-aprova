import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { Imoveis } from './Imoveis'
import { NAVBAR_DO_GERENTE } from './navbar'

const meta: Meta<typeof Imoveis> = {
	title: 'Hub/Admin/A09 Imóveis',
	component: Imoveis,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Imoveis> = {
	parameters: { fidelity: { pen: 'P3K8d', kind: 'screens' } },
	args: {
		aoNovoEmpreendimento: () => {},
		iniciais: 'GF',
		disponiveis: { valor: 123, detalhe: '46% do estoque' },
		emNegociacao: { valor: 42, detalhe: '16 reservadas' },
		vendidasNoMes: { valor: 9, detalhe: '84 no total' },
		empreendimentos: [
			{
				id: '1',
				nome: 'Reserva do Vale',
				unidades: 96,
				disponiveis: 40,
				emNegociacao: 18,
				reservadas: 7,
				vendidas: 30,
				bloqueadas: 1,
				situacao: 'PUBLICADO',
			},
			{
				id: '2',
				nome: 'Vista Norte',
				unidades: 78,
				disponiveis: 34,
				emNegociacao: 12,
				reservadas: 4,
				vendidas: 27,
				bloqueadas: 1,
				situacao: 'PUBLICADO',
			},
			{
				id: '3',
				nome: 'Parque das Águas',
				unidades: 62,
				disponiveis: 27,
				emNegociacao: 9,
				reservadas: 5,
				vendidas: 20,
				bloqueadas: 1,
				situacao: 'PUBLICADO',
			},
			{
				id: '4',
				nome: 'Alto da Serra',
				unidades: 32,
				disponiveis: 22,
				emNegociacao: 3,
				reservadas: 0,
				vendidas: 7,
				bloqueadas: 0,
				situacao: 'PRE_LANCAMENTO',
			},
		],
		bloqueadas: [
			{
				id: 'b1',
				unidade: 'Reserva do Vale · T3 · 1201',
				motivo: 'Laudo de vistoria pendente',
				quando: 'há 6 d',
			},
			{
				id: 'b2',
				unidade: 'Vista Norte · T1 · 208',
				motivo: 'Permuta com o terreno · não comercializar',
				quando: 'há 22 d',
			},
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A09} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
