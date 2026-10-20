import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { AREAS_DO_CORRETOR, AREAS_DO_GERENTE } from '../Navbar'
import { Notificacoes } from './Notificacoes'

const meta: Meta<typeof Notificacoes> = {
	title: 'Hub/Comuns/G02 Notificações',
	component: Notificacoes,
	parameters: { layout: 'fullscreen' },
}
export default meta

/**
 * A caixa de um corretor, com os textos que a API grava (`regras.ts`). Sem `fidelity`: a G02 ainda não
 * tem nó no pen (task 36); a tela usa as peças do catálogo.
 */
export const Padrao: StoryObj<typeof Notificacoes> = {
	args: {
		iniciais: 'MS',
		areas: AREAS_DO_CORRETOR,
		aba: 'nao-lidas',
		contagem: { total: 12, naoLidas: 3 },
		itens: [
			{
				id: 'n1',
				titulo: 'Lead enviado a você · aceite em 5 minutos',
				descricao: 'Ana Paula Santos · aceite em até 5 minutos, até 14:32',
				quando: 'agora',
				lida: false,
				href: '/dwhub/leads',
			},
			{
				id: 'n2',
				titulo: 'Simulação pronta',
				descricao: 'Carlos Henrique Lima · a simulação da Caixa foi registrada',
				quando: 'há 40 min',
				lida: false,
				href: '/dwhub/negociacoes/7b1c',
			},
			{
				id: 'n3',
				titulo: 'Correção de documento solicitada',
				descricao: 'Comprovante de renda de Bruna Costa · documento ilegível',
				quando: 'há 3 h',
				lida: false,
				href: '/dwhub/clientes/2f9a/documentos',
			},
		],
	},
}

/** "Todas": as lidas ficam esmaecidas e sem "Marcar como lida"; o aviso sem tela não é link. */
export const Todas: StoryObj<typeof Notificacoes> = {
	args: {
		...Padrao.args,
		aba: 'todas',
		verMais: true,
		itens: [
			...(Padrao.args?.itens ?? []),
			{
				id: 'n4',
				titulo: 'Follow-up do mês',
				descricao: 'Diego Barros · hoje é dia de voltar a falar com ele',
				quando: 'há 1 d',
				lida: true,
				href: '/dwhub/follow-ups',
			},
			{
				id: 'n5',
				titulo: 'Correção de dados pedida pelo titular',
				descricao: 'Os dados de um cliente foram corrigidos a pedido dele',
				quando: 'há 4 d',
				lida: true,
				href: null,
			},
		],
	},
}

/**
 * O Gerente filtrando (filtros de 20/10): "Documentos", e só o que é ação do correspondente. O aviso do
 * documento não tem tela para o Gerente (a A07 é do correspondente), então não é link.
 */
export const Filtrada: StoryObj<typeof Notificacoes> = {
	args: {
		iniciais: 'RG',
		areas: AREAS_DO_GERENTE,
		aba: 'nao-lidas',
		// os números que a conectada passa com filtro (C-5): os do filtro, não os da caixa
		contagem: { total: 3, naoLidas: 1 },
		filtrando: true,
		naoLidasNoFiltro: 1,
		vazio: 'Nenhuma notificação não lida em "Documentos" para o correspondente.',
		seletores: [
			{
				chave: 'assunto',
				nome: 'Filtrar por assunto',
				rotulo: 'Documentos',
				escolhido: 'documentos',
				opcoes: [
					{ id: '', rotulo: 'Todos os assuntos' },
					{ id: 'documentos', rotulo: 'Documentos · 3' },
					{ id: 'financiamento', rotulo: 'Financiamento · 2' },
				],
			},
			{
				chave: 'tipo',
				nome: 'Filtrar por tipo',
				rotulo: 'Todos os tipos',
				escolhido: '',
				opcoes: [
					{ id: '', rotulo: 'Todos os tipos' },
					{ id: 'DOCUMENTO_PARA_REVISAR', rotulo: 'Documento para revisar · 1' },
					{ id: 'PENDENCIA_DO_CORRESPONDENTE', rotulo: 'Pendência do correspondente · 2' },
				],
			},
			{
				chave: 'quem',
				nome: 'Filtrar por quem age',
				rotulo: 'Correspondente',
				escolhido: 'CORRESPONDENTE',
				opcoes: [
					{ id: '', rotulo: 'Todos os responsáveis' },
					{ id: 'CORRETOR', rotulo: 'Corretor · 3' },
					{ id: 'CORRESPONDENTE', rotulo: 'Correspondente · 2' },
				],
			},
		],
		itens: [
			{
				id: 'g1',
				titulo: 'Documento para revisar',
				descricao: 'Comprovante de renda de Bruna Costa, anexado por Marcos Silva',
				quando: 'há 20 min',
				lida: false,
				href: null,
			},
		],
	},
}

/** A caixa sem nada novo. */
export const Vazia: StoryObj<typeof Notificacoes> = {
	args: { ...Padrao.args, contagem: { total: 12, naoLidas: 0 }, itens: [] },
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => <EstadoDaTela forma={ESQUELETO_DA_TELA.G02} navbar={{ iniciais: 'MS' }} />,
}
