import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { formularioDaLeitura } from '@/lib/hub/simulacao'
import { EstadoDaTela } from '../EstadoDaTela'
import { AREAS_DO_CORRETOR } from '../Navbar'
import { CadastrarSimulacao } from './CadastrarSimulacao'
import { NAVBAR_DO_CORRESPONDENTE } from './conectadas/navbar'

const meta: Meta<typeof CadastrarSimulacao> = {
	title: 'Hub/Correspondente/C04 Cadastrar simulação',
	component: CadastrarSimulacao,
	parameters: { layout: 'fullscreen' },
}
export default meta

/** A leitura de um PDF do simulador, com valores inventados. */
const { formulario, doPdf } = formularioDaLeitura({
	valorAvaliacao: '345000.00',
	valorUnidade: '342000.00',
	valorFinanciado: '260200.00',
	entrada: '42000.00',
	subsidio: '18500.00',
	cotaMaximaPct: '80.00',
	comprometimentoRendaPct: '28.86',
	prazoMeses: 360,
	prazoMaximoMeses: 420,
	carenciaMeses: 0,
	sistemaAmortizacao: 'PRICE / TR',
	seguradora: 'CAIXA SEGURADORA',
	tipoPagamento: 'Débito em conta',
	parcelaEstimada: '1847.00',
	jurosNominais: 'TR + 4.5000% a.a.',
	jurosEfetivos: 'TR + 4.5941% a.a.',
	descontoJurosPct: null,
	tipoPessoa: 'Física',
	tipoFinanciamento: 'Aquisição de imóvel novo',
	cidade: 'JOAO PESSOA - PB',
	itemProduto: 'NPMCMV - Imóvel Novo Individual',
	rendaConsiderada: '6400.00',
	prazoConstrucaoMeses: null,
	dataSimulacao: '2026-08-20',
	perguntas: {
		fgtsTresAnos: true,
		subsidioAnterior: false,
		relacionamentoCaixa: true,
		servidorPublico: false,
		creditoSalarioOuPrevidencia: false,
		maisDeUmComprador: false,
		loteAlienado: false,
	},
})

const base = {
	iniciais: 'RC',
	subtitulo: 'Ana Paula Santos · Reserva do Vale · T2 · 704 · processo 2026-0841',
	limiteMb: 10,
	formulario,
	doPdf,
	erros: {},
	anteriores: [
		{ id: '1', data: '20/08/2026', detalhe: 'Parcela R$ 1.847 · prazo 360 meses', vigente: true },
		{ id: '2', data: '14/08/2026', detalhe: 'Parcela R$ 2.104 · prazo 300 meses', vigente: false },
	],
}

/**
 * A aba de dados, conferindo a leitura. É a C04 do pen (YjEGi): as abas, os dois painéis
 * (resultado; operação e as perguntas) e a marca "do PDF" em cada campo lido. Os proponentes saíram
 * em 28/09, e o pen precisa perder o painel deles.
 */
export const Padrao: StoryObj<typeof CadastrarSimulacao> = {
	parameters: { fidelity: { pen: 'YjEGi', kind: 'screens' } },
	args: {
		...base,
		aba: 'DADOS',
		anexo: { fase: 'lido', arquivo: 'simulacao.pdf', lidos: 32, total: 32, faltaram: [] },
	},
}

/** A aba "Anexar PDF da Caixa" depois da leitura, com dois campos que faltaram (C04.1 no pen). */
export const AnexoLido: StoryObj<typeof CadastrarSimulacao> = {
	parameters: { fidelity: { pen: 'Wmnrt', kind: 'screens' } },
	args: {
		...base,
		aba: 'ANEXO',
		anexo: {
			fase: 'lido',
			arquivo: 'simulacao.pdf',
			lidos: 30,
			total: 32,
			faltaram: ['Item de produto', 'Seguradora'],
		},
	},
}

/** O PDF escolhido não é o do simulador (C04.2 no pen). */
export const AnexoNaoReconhecido: StoryObj<typeof CadastrarSimulacao> = {
	parameters: { fidelity: { pen: 'q9qzN', kind: 'screens' } },
	args: {
		...base,
		aba: 'ANEXO',
		anexo: {
			fase: 'erro',
			arquivo: 'extrato.pdf',
			mensagem: 'Este PDF não é a simulação do simulador do banco.',
		},
	},
}

/**
 * O corretor simula na carteira dele (task 66, decisão 8 da reunião de 29/09): a mesma tela, com o
 * menu dele e Clientes ativo. Fora da régua: o pen só desenha a C04 do correspondente.
 */
export const PeloCorretor: StoryObj<typeof CadastrarSimulacao> = {
	args: { ...Padrao.args, menu: { areas: AREAS_DO_CORRETOR, ativa: 'clientes' } },
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.C04} navbar={{ ...NAVBAR_DO_CORRESPONDENTE, iniciais: 'RC' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof CadastrarSimulacao> = {
	args: AnexoLido.args,
	parameters: { movimento: true },
}
