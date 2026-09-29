import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from '../DialogosDaNegociacao'
import { rotuloNoCabecalho, SITUACAO_NEGOCIACAO } from '../etapas'
import { AvisoEmConstrucao } from '../perfil/EmConstrucao'
import { NegociacaoDoCorretor } from './Negociacao'

const meta: Meta<typeof NegociacaoDoCorretor> = {
	title: 'Hub/Corretor/B08 Negociação',
	component: NegociacaoDoCorretor,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'P8i5D', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		cliente: { iniciais: 'AS', nome: 'Ana Paula Santos' },
		etapa: rotuloNoCabecalho('FINANCIAMENTO', SITUACAO_NEGOCIACAO.FINANCIAMENTO),
		dados: 'Reserva do Vale · T2 · 704  ·  R$ 342.000  ·  negociação iniciada em 18/08',
		abaAtiva: 'JORNADA',
		acoes: {
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: false,
			registrarContrato: false,
		},
		telefone: '83999994821',
		passos: [
			{ titulo: 'Interesse recebido', detalhe: '12/08', estado: 'feito' },
			{ titulo: 'Contato realizado', detalhe: '12/08', estado: 'feito' },
			{ titulo: 'Visita agendada', detalhe: '15/08 · realizada em 16/08', estado: 'feito' },
			{ titulo: 'Cliente escolheu a unidade', detalhe: '18/08', estado: 'feito' },
			{ titulo: 'Negociação iniciada', detalhe: '18/08 · unidade bloqueada', estado: 'feito' },
			{
				titulo: 'Financiamento em andamento',
				detalhe: 'com Rodrigo Caldas desde 23/08',
				estado: 'atual',
			},
			{ titulo: 'Contrato assinado', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Imóvel entregue', detalhe: '—', estado: 'futuro' },
		],
		financiamento: [
			{ rotulo: 'Correspondente', valor: 'Rodrigo Caldas' },
			{ rotulo: 'Situação', valor: 'Em análise' },
			{ rotulo: 'Parcela estimada', valor: 'R$ 1.847' },
			{ rotulo: 'Entrada', valor: 'R$ 42.000' },
			{ rotulo: 'Última atualização', valor: '23/08 · há 11 dias' },
		],
		pendencia: {
			subtitulo: 'Criada por Rodrigo Caldas há 1 dia',
			texto: 'Comprovante de residência ilegível. Peça um novo ao cliente pelo WhatsApp e anexe aqui.',
		},
	},
}

/** LigPx: a B08 com a aba Documentos ativa, em construção (spec, "Pen"). */
export const AbaDocumentosEmConstrucao: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'LigPx', kind: 'screens' } },
	args: {
		...Padrao.args,
		abaAtiva: 'DOCUMENTOS',
		conteudoDaAba: <AvisoEmConstrucao id="abas-da-negociacao" />,
	},
}

const SUBTITULO = 'Ana Paula Santos · Reserva do Vale · T2 · 704'

/** XHcq3: depois do contrato, só o WhatsApp e o aviso ao Dono (decisão 7a). */
export const ContratoAssinado: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'XHcq3', kind: 'screens' } },
	args: {
		...Padrao.args,
		etapa: { rotulo: 'Contrato assinado', tom: 'green' },
		acoes: {
			trocar: 'oculto',
			cancelar: 'oculto',
			avisarDesistencia: true,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: false,
			registrarContrato: false,
		},
	},
}

/** TEUzt · B08.1 Trocar unidade. */
export const TrocandoUnidade: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'TEUzt', kind: 'screens' } },
	args: {
		...Padrao.args,
		dialogo: (
			<TrocarUnidade
				subtitulo="Hoje: Reserva do Vale · T2 · 704"
				empreendimentos={[{ id: 'e1', nome: 'Reserva do Vale' }]}
				empreendimentoId="e1"
				unidades={[{ id: 'u1', rotulo: 'T3 · 1102' }]}
				unidadeNovaId="u1"
				motivo="O cliente prefere o andar mais alto."
			/>
		),
	},
}

/** wJ9yy · B08.2 Cancelar negociação. */
export const CancelandoNegociacao: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'wJ9yy', kind: 'screens' } },
	args: {
		...Padrao.args,
		dialogo: <CancelarNegociacao subtitulo={SUBTITULO} motivo="O cliente desistiu da compra." />,
	},
}

/** dpig6 · B08.3 Avisar o Dono, sobre a B08 em contrato assinado. */
export const AvisandoDesistencia: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'dpig6', kind: 'screens' } },
	args: {
		...ContratoAssinado.args,
		dialogo: <AvisarDesistencia subtitulo={SUBTITULO} motivo="O cliente perdeu o emprego e quer desistir." />,
	},
}

/** Pedido antigo pendente: troca e cancelamento aparecem desligados, com a dica. */
export const ComPedidoAntigo: StoryObj<typeof NegociacaoDoCorretor> = {
	args: {
		...Padrao.args,
		acoes: {
			trocar: 'desligado',
			cancelar: 'desligado',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: false,
			registrarContrato: false,
		},
		dicaDesligado: 'Há um pedido antigo desta negociação esperando o Dono. Ele precisa decidi-lo antes.',
	},
}

/** O erro da API no diálogo, no `dwhub-erro` abaixo da nota. */
export const CancelandoComErro: StoryObj<typeof NegociacaoDoCorretor> = {
	args: {
		...Padrao.args,
		dialogo: (
			<CancelarNegociacao
				subtitulo={SUBTITULO}
				motivo="O cliente desistiu da compra."
				erro="Há um pedido antigo desta negociação esperando o Dono. Ele precisa decidi-lo antes."
			/>
		),
	},
}

/** Cliente sem telefone: o cabeçalho diz "sem telefone cadastrado" no lugar do WhatsApp. */
export const SemTelefone: StoryObj<typeof NegociacaoDoCorretor> = {
	args: { ...Padrao.args, telefone: null },
}

/** zq3Jp · B08.4: sem processo ainda, o painel do financiamento pede a sinalização (fase 1D). */
export const SemProcesso: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'zq3Jp', kind: 'screens' } },
	args: {
		...Padrao.args,
		etapa: SITUACAO_NEGOCIACAO.INICIADA,
		acoes: {
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'ligado',
			aceitarSimulacao: false,
			registrarContrato: false,
		},
		passos: (Padrao.args?.passos ?? []).map(p =>
			p.titulo === 'Negociação iniciada'
				? { ...p, estado: 'atual' as const }
				: p.titulo === 'Financiamento em andamento'
					? { ...p, detalhe: '—', estado: 'futuro' as const }
					: p,
		),
		financiamento: null,
		pendencia: null,
	},
}

/** bLAhK · B08.5: o processo em contrato emitido, com "Registrar contrato assinado" abaixo dos dados. */
export const ContratoEmitido: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'bLAhK', kind: 'screens' } },
	args: {
		...Padrao.args,
		acoes: {
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: false,
			registrarContrato: true,
		},
		financiamento: (Padrao.args?.financiamento ?? []).map(d =>
			d.rotulo === 'Situação' ? { ...d, valor: 'Em conformidade' } : d,
		),
		pendencia: null,
	},
}

/**
 * A simulação pronta, com o PDF (spec da simulação por PDF, §5): a "Situação" diz que está pronta,
 * e "Ver PDF" e "Baixar PDF" aparecem no painel. No pen é a `DEwbl` (B08.6).
 */
export const ComSimulacaoPronta: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'DEwbl', kind: 'screens' } },
	args: {
		...Padrao.args,
		financiamento: [
			{ rotulo: 'Correspondente', valor: 'Rodrigo Caldas' },
			{ rotulo: 'Situação', valor: 'Simulação pronta' },
			{ rotulo: 'Parcela estimada', valor: 'R$ 1.847' },
			{ rotulo: 'Entrada', valor: 'R$ 42.000' },
			{ rotulo: 'Última atualização', valor: '20/08 · há 2 dias' },
		],
		pendencia: null,
		pdfDaSimulacao: {},
	},
}

/**
 * As abas Negociação do cliente na visão do Dono (D05): só leitura, decisão 11 do Hub sem admin.
 * Sem frame no pen: é a B08 embutida sem os botões da barra e das pendências.
 */
export const NaVisaoDoDono: StoryObj<typeof NegociacaoDoCorretor> = {
	name: 'D05 · Aba Negociação do cliente (Dono, só leitura)',
	args: {
		...ComSimulacaoPronta.args,
		embutido: true,
		somenteLeitura: true,
		acoes: {
			trocar: 'oculto',
			cancelar: 'oculto',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: false,
			registrarContrato: false,
		},
	},
}
