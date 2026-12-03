import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Interesses } from './AbasDeLeitura.stories'
import { Cliente, type ClienteProps } from './Cliente'
import { Padrao as ClienteDoAdmin } from './Cliente.stories'
import { Clientes, type ClientesProps } from './Clientes'
import { Padrao as ClientesDoAdmin } from './Clientes.a03.stories'
import { NAVBAR_DO_GERENTE } from './navbar'

const meta: Meta = {
	title: 'Hub/Gerente/D04–D05 Clientes',
	parameters: { layout: 'fullscreen' },
}
export default meta

/** D04: a A03 do Gerente — todos os clientes, só leitura, com o menu dele e sem ação. */
export const Carteira: StoryObj<typeof Clientes> = {
	parameters: { fidelity: { pen: 'yr68K', kind: 'screens' } },
	render: args => <Clientes {...args} />,
	args: {
		...(ClientesDoAdmin.args as ClientesProps),
		navbarDoPapel: { ...NAVBAR_DO_GERENTE, acao: undefined },
	},
}

/**
 * Task 42: a carteira na página 2 de 7, com a paginação abaixo da tabela (D04.1, C · Paginação). As linhas
 * são as do yr68K: a story mede o desenho, não a conta das 50.
 */
export const CarteiraNaPagina2: StoryObj<typeof Clientes> = {
	parameters: { fidelity: { pen: 'BGJkG', kind: 'screens' } },
	render: args => <Clientes {...args} />,
	args: {
		...(Carteira.args as ClientesProps),
		paginacao: { pagina: { atual: 2, porPagina: 50, total: 342 } },
	},
}

/**
 * Task 72: a carteira do Gerente com o filtro do crédito e as etiquetas — a primeira linha espera a análise
 * de crédito, a segunda teve o crédito recusado. Fora do pen (vai para a task 36): a `Carteira`, sem
 * `filtroDeCredito` nem `credito`, fica como o yr68K.
 */
export const CarteiraComCredito: StoryObj<typeof Clientes> = {
	render: args => <Clientes {...args} />,
	args: {
		...(Carteira.args as ClientesProps),
		filtroDeCredito: { escolhido: null },
		clientes: (Carteira.args as ClientesProps).clientes.map((c, i) =>
			i === 0
				? { ...c, credito: 'AGUARDANDO_ANALISE' }
				: i === 1
					? { ...c, etapa: 'FINANCIAMENTO', credito: 'NAO_APROVADO' }
					: c,
		),
	},
}

/**
 * 125-A: o corretor e o crédito ligados e a busca: dois chips, "Filtrar (2)", o "Limpar tudo" e o "1 de 342 clientes".
 * Fora do pen e da régua.
 */
export const FiltradaPorCorretorECredito: StoryObj<typeof Clientes> = {
	render: args => <Clientes {...args} />,
	args: {
		...(CarteiraComCredito.args as ClientesProps),
		corretores: [
			{ id: 'c1', rotulo: 'Marina Souza' },
			{ id: 'c2', rotulo: 'Diego Barros' },
		],
		corretorId: 'c1',
		filtroDeCredito: { escolhido: 'AGUARDANDO_ANALISE' },
		busca: 'ana',
		total: 1,
		clientes: (CarteiraComCredito.args as ClientesProps).clientes.slice(0, 1),
	},
}

/**
 * Task 41: a aba "Contrato assinado" com um assinado e um entregue, cada um com o seu selo. Fora do pen:
 * as telas A03, B04 e B16 do pen não têm cliente entregue (a task 36 pode acrescentar).
 */
export const ContratoEEntrega: StoryObj<typeof Clientes> = {
	render: args => <Clientes {...args} />,
	args: {
		...(Carteira.args as ClientesProps),
		abaAtiva: 'CONTRATO_ASSINADO',
		clientes: (Carteira.args as ClientesProps).clientes
			.slice(0, 2)
			.map((c, i) => ({ ...c, etapa: i === 0 ? 'CONTRATO_ASSINADO' : 'IMOVEL_ENTREGUE', credito: null })),
	},
}

/** D05: a A04 do Gerente — sem trocar corretor, sem abrir negociação, sem trocar responsável. */
export const Detalhe: StoryObj<typeof Cliente> = {
	parameters: { fidelity: { pen: 'm4HQL', kind: 'screens' } },
	render: args => <Cliente {...args} />,
	args: { ...(ClienteDoAdmin.args as ClienteProps), doGerente: true },
}

/** FZBr5: os interesses do cliente, só leitura, como as outras abas do Gerente (task 24/36). */
export const AbaInteresses: StoryObj<typeof Cliente> = {
	parameters: { fidelity: { pen: 'FZBr5', kind: 'screens' } },
	render: args => <Cliente {...args} />,
	args: {
		...(ClienteDoAdmin.args as ClienteProps),
		doGerente: true,
		abaAtiva: 'INTERESSES',
		conteudoDaAba: Interesses.args?.conteudoDaAba,
	},
}
