import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRESPONDENTE } from './conectadas/navbar'
import { Processo } from './Processo'

const meta: Meta<typeof Processo> = {
	title: 'Hub/Correspondente/C02 Processo Caixa',
	component: Processo,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Processo> = {
	parameters: { fidelity: { pen: 'D9JHcC', kind: 'screens' } },
	args: {
		iniciaisUsuario: 'RC',
		processo: {
			titulo: 'Ana Paula Santos · 2026-0841',
			iniciais: 'AS',
			situacao: { rotulo: 'Em análise há 11 dias', tom: 'info' },
			dados: 'Reserva do Vale · T2 · 704  ·  quem cuida do cliente é Marina Souza',
		},
		// O pen desenha as quatro ações e o "Avançar etapa" ligado; a API só liga o que a etapa admite.
		acoes: [
			'REGISTRAR_CONFORMIDADE',
			'REGISTRAR_INCONFORMIDADE',
			'CADASTRAR_SIMULACAO',
			'REENVIAR',
			'REGISTRAR_ENVIO',
			'AVANCAR_ETAPA',
		],
		contagem: { documentos: 9, simulacoes: 2, retornos: 3 },
		abaAtiva: 'ETAPAS',
		etapas: [
			{
				titulo: 'Documentos recebidos',
				detalhe: '19/08 · 7 arquivos anexados por Marina Souza',
				estado: 'feito',
			},
			{ titulo: 'Simulação', detalhe: '20/08 · parcela estimada de R$ 1.847', estado: 'feito' },
			{ titulo: 'Aguardando assinatura', detalhe: '21/08', estado: 'feito' },
			{ titulo: 'Documentação enviada', detalhe: '23/08 · protocolo 2026-0841', estado: 'feito' },
			{ titulo: 'Em análise', detalhe: 'desde 23/08 · sem resposta há 11 dias', estado: 'atual' },
			{ titulo: 'Conformidade', detalhe: '—', estado: 'futuro' },
		],
		retornos: [
			{
				id: '1',
				tipo: 'CONFORMIDADE',
				titulo: 'Documentação recebida pelo banco',
				detalhe: '23/08 · protocolo confirmado',
			},
			{
				id: '2',
				tipo: 'INCONFORMIDADE',
				titulo: 'Comprovante de renda desatualizado',
				detalhe: '14/08 · resolvida em 19/08',
			},
		],
		documentos: [],
		simulacoes: [],
		hrefs: { retorno: '#', simulacao: '#', pendencia: '#' },
	},
}

/** Correção pedida ao corretor e ainda aberta: sem conformidade, com o aviso; outra correção cabe. */
export const CorrecaoComOCorretor: StoryObj<typeof Processo> = {
	args: {
		...Padrao.args,
		processo: {
			...(Padrao.args?.processo as NonNullable<NonNullable<typeof Padrao.args>['processo']>),
			situacao: { rotulo: 'Não conforme há 2 dias', tom: 'danger' },
		},
		acoes: ['REGISTRAR_INCONFORMIDADE'],
	},
}

/**
 * Task 03, fora do pen: aguardando assinatura com o formulário já liberado. Troca o arquivo ou registra
 * o assinado; o envio ao banco só aparece depois do assinado. Desde a task 87 (08/10) o "Cadastrar nova
 * simulação" não aparece depois do aceite: o "Refazer simulação" fica no painel da aba Simulações.
 */
export const AguardandoAssinatura: StoryObj<typeof Processo> = {
	args: {
		...Padrao.args,
		processo: {
			...(Padrao.args?.processo as NonNullable<NonNullable<typeof Padrao.args>['processo']>),
			titulo: 'Ana Paula Santos',
			situacao: { rotulo: 'Aguardando assinatura há 2 dias', tom: 'warn' },
		},
		acoes: ['LIBERAR_FORMULARIO', 'REGISTRAR_ASSINADO_RECEBIDO', 'REFAZER_SIMULACAO'],
		formularioLiberado: true,
		aoLiberarFormulario: () => {},
		aoRefazerSimulacao: () => {},
		etapas: [
			{ titulo: 'Documentos recebidos', detalhe: '19/08 · 7 arquivos anexados', estado: 'feito' },
			{ titulo: 'Análise de crédito', detalhe: '20/08 · Aprovado · 30% do imóvel', estado: 'feito' },
			{ titulo: 'Simulação', detalhe: '21/08 · parcela estimada de R$ 1.847', estado: 'feito' },
			{
				titulo: 'Aguardando assinatura',
				detalhe: '22/08 · formulário liberado em 22/08',
				estado: 'atual',
			},
			{ titulo: 'Documentação enviada', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Em análise', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Conformidade', detalhe: '—', estado: 'futuro' },
		],
	},
}

/**
 * Task 88, fora do pen: o corretor registrou o assinado subindo o PDF. O correspondente baixa o arquivo e
 * registra o envio ao banco.
 */
export const AssinadoPeloCorretor: StoryObj<typeof Processo> = {
	args: {
		...AguardandoAssinatura.args,
		acoes: ['REGISTRAR_ENVIO', 'REFAZER_SIMULACAO', 'BAIXAR_ASSINADO'],
		aoBaixarAssinado: () => {},
		etapas: (AguardandoAssinatura.args?.etapas ?? []).map(e =>
			e.titulo === 'Aguardando assinatura'
				? { ...e, detalhe: '22/08 · formulário liberado em 22/08 · assinado recebido em 24/08, com o PDF' }
				: e,
		),
	},
}

/**
 * Task 97: a aba Documentos com dois pedidos de documento personalizado; o que o correspondente pediu, sem
 * arquivo, tem o "Cancelar pedido". Fora da régua: o pen não desenha o pedido.
 */
export const PedidoParaCancelar: StoryObj<typeof Processo> = {
	args: {
		...Padrao.args,
		abaAtiva: 'DOCUMENTOS',
		aoPedirDocumento: () => {},
		documentos: [
			{ id: 'd1', nome: 'Documento de identidade', situacao: 'APROVADO' },
			{ id: 'v1', nome: 'Declaração do empregador', situacao: 'PEDIDO', aoCancelar: () => {} },
			{ id: 'v2', nome: 'Certidão de casamento', situacao: 'PEDIDO' },
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.C02} navbar={{ ...NAVBAR_DO_CORRESPONDENTE, iniciais: 'RC' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof Processo> = {
	args: Padrao.args,
	parameters: { movimento: true },
}
