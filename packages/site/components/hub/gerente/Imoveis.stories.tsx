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

/** Task 36: desenho atualizado para os empreendimentos sem unidades da task 93. */
export const Padrao: StoryObj<typeof Imoveis> = {
	parameters: { fidelity: { pen: 'P3K8d', kind: 'screens' } },
	args: {
		aoNovoEmpreendimento: () => {},
		aoEditar: () => {},
		aoAlternarPublicacao: () => {},
		iniciais: 'GF',
		publicados: { valor: 2, detalhe: 'à venda no app' },
		preLancamento: { valor: 1, detalhe: 'fora do app e da venda' },
		semValor: { valor: 1, detalhe: 'sem ele, a venda não assina' },
		empreendimentos: [
			{ id: '1', nome: 'Reserva do Vale', valor: 'R$ 281.000', situacao: 'PUBLICADO' },
			{ id: '2', nome: 'Alto da Serra', valor: 'Valor a informar', situacao: 'PUBLICADO' },
			{ id: '3', nome: 'Vista Norte', valor: 'R$ 334.000', situacao: 'PRE_LANCAMENTO' },
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A09} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
