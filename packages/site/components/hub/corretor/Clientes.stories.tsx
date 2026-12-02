import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { ClientesDoCorretor } from './Clientes'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

const meta: Meta<typeof ClientesDoCorretor> = {
	title: 'Hub/Corretor/B04 Meus clientes',
	component: ClientesDoCorretor,
	parameters: { layout: 'fullscreen' },
	// Ligada, leva à B14; aqui é só o botão da navbar existir.
	args: { aoNovoCliente: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof ClientesDoCorretor> = {
	parameters: { fidelity: { pen: 'nHnV7', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		abaAtiva: 'TODOS',
		busca: '',
		contagem: { TODOS: 32, EM_NEGOCIACAO: 12, AGUARDANDO_DOCUMENTO: 5, SEM_NEGOCIACAO: 15 },
		// o desenho do pen (nHnV7): "Filtrar" sem filtro ligado e "32 clientes"
		total: 32,
		clientes: [
			{
				id: '1',
				nome: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				correspondente: 'Rodrigo Caldas',
				atualizado: 'há 2 h',
				telefone: '83999994821',
				etapa: 'FINANCIAMENTO',
			},
			{
				id: '2',
				nome: 'Carlos Henrique Lima',
				cpf: '•••.927.•••-••',
				unidade: 'Vista Norte · T1 · 302',
				correspondente: 'Rodrigo Caldas',
				atualizado: 'há 5 h',
				telefone: '83999994821',
				etapa: 'TROCA_SOLICITADA',
			},
			{
				id: '3',
				nome: 'Thiago Souza',
				cpf: '•••.639.•••-••',
				unidade: 'Reserva do Vale · T2 · 411',
				correspondente: 'Rodrigo Caldas',
				atualizado: 'há 20 min',
				telefone: '83999994821',
				etapa: 'UNIDADE_ESCOLHIDA',
			},
			{
				id: '4',
				nome: 'Letícia Prado',
				cpf: '•••.815.•••-••',
				unidade: 'Vista Norte · T1 · 1104',
				correspondente: null,
				atualizado: 'há 4 h',
				telefone: '83999994821',
				etapa: 'INTERESSE_RECEBIDO',
			},
			{
				id: '5',
				nome: 'Priscila Andrade',
				cpf: '•••.390.•••-••',
				unidade: null,
				correspondente: null,
				atualizado: 'há 7 d',
				telefone: '83999994821',
				etapa: 'SEM_CONTATO',
			},
			{
				id: '6',
				nome: 'Ricardo Alencar',
				cpf: '•••.554.•••-••',
				unidade: 'Parque das Águas · T4 · 507',
				correspondente: 'Fernanda Melo',
				atualizado: 'há 1 d',
				telefone: '83999994821',
				etapa: 'DOCUMENTOS',
			},
			{
				id: '7',
				nome: 'Vanessa Cordeiro',
				cpf: '•••.201.•••-••',
				unidade: 'Reserva do Vale · T3 · 802',
				correspondente: 'Luiz Tavares',
				atualizado: 'há 3 d',
				telefone: null,
				etapa: 'CONTRATO_ASSINADO',
			},
		],
	},
}

/**
 * O selo "Simulação pronta" (spec da simulação por PDF, §5): o processo vivo está em `SIMULACAO`.
 * No pen é a `n4Lt8X`, cópia da `nHnV7` com o selo trocado na primeira linha.
 */
export const ComSimulacaoPronta: StoryObj<typeof ClientesDoCorretor> = {
	parameters: { fidelity: { pen: 'n4Lt8X', kind: 'screens' } },
	args: {
		...Padrao.args,
		clientes: (Padrao.args?.clientes ?? []).map((c, i) =>
			i === 0 ? { ...c, etapa: 'SIMULACAO_PRONTA' } : c,
		),
	},
}

/**
 * Task 72: a etiqueta do crédito na primeira linha (o crédito não aprovado), no lugar de "Financiamento".
 * Fora do pen (vai para a task 36): a `Padrao`, sem `credito`, fica como o nHnV7.
 */
export const ComCreditoNaoAprovado: StoryObj<typeof ClientesDoCorretor> = {
	args: {
		...Padrao.args,
		clientes: (Padrao.args?.clientes ?? []).map((c, i) => (i === 0 ? { ...c, credito: 'NAO_APROVADO' } : c)),
	},
}

/**
 * 125-A: a etapa "Documentos" ligada na aba "Todos" e a busca: o chip, o "Filtrar (1)", o "Limpar tudo" e o "1 de 32
 * clientes" (a etapa recorta a lista e não a contagem da aba). Fora do pen e da régua.
 */
export const ComEtapaEBusca: StoryObj<typeof ClientesDoCorretor> = {
	args: {
		...Padrao.args,
		etapa: 'DOCUMENTOS',
		busca: 'ricardo',
		total: 1,
		clientes: (Padrao.args?.clientes ?? []).filter(c => c.etapa === 'DOCUMENTOS'),
	},
}

/** A carteira sem cliente: a tabela diz isso, em vez de ficar só no cabeçalho (anexo B, item 45). */
export const Vazia: StoryObj<typeof ClientesDoCorretor> = {
	args: {
		iniciais: 'MS',
		abaAtiva: 'TODOS',
		busca: '',
		contagem: { TODOS: 0, EM_NEGOCIACAO: 0, AGUARDANDO_DOCUMENTO: 0, SEM_NEGOCIACAO: 0 },
		total: 0,
		clientes: [],
	},
}

/** A busca que não achou ninguém. */
export const BuscaSemResultado: StoryObj<typeof ClientesDoCorretor> = {
	args: { ...Vazia.args, busca: 'Joaquim' },
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B04} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}
