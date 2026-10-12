import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { AvisoFlutuante } from '../AvisoFlutuante'
import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from '../DialogosDaNegociacao'
import { EstadoDaTela } from '../EstadoDaTela'
import { rotuloNoCabecalho, SITUACAO_NEGOCIACAO } from '../etapas'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { DialogoDeEntrega } from './DialogoDeEntrega'
import { DocumentosDoCliente, type DocumentosDoClienteProps } from './Documentos'
import { Padrao as DocumentosPadrao } from './Documentos.stories'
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
		contagem: { DOCUMENTOS: 7, VISITAS: 2 },
		acoes: {
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: 'oculto',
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

/**
 * LigPx: a B08 com a aba Documentos ativa, que é a B09 embutida (#121). O LigPx do pen ainda desenha
 * a aba em construção: a régua reprova até a task 36 redesenhá-lo.
 */
export const AbaDocumentos: StoryObj<typeof NegociacaoDoCorretor> = {
	parameters: { fidelity: { pen: 'LigPx', kind: 'screens' } },
	args: {
		...Padrao.args,
		abaAtiva: 'DOCUMENTOS',
		conteudoDaAba: <DocumentosDoCliente {...(DocumentosPadrao.args as DocumentosDoClienteProps)} embutido />,
	},
}

const SUBTITULO = 'Ana Paula Santos · Reserva do Vale · T2 · 704'

/** XHcq3: depois do contrato, só o WhatsApp e o aviso ao Gerente (decisão 7a). */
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
			aceitarSimulacao: 'oculto',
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

/** dpig6 · B08.3 Avisar o Gerente, sobre a B08 em contrato assinado. */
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
			aceitarSimulacao: 'oculto',
			registrarContrato: false,
		},
		dicaDesligado: 'Há um pedido antigo desta negociação esperando o Gerente. Ele precisa decidi-lo antes.',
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
				erro="Há um pedido antigo desta negociação esperando o Gerente. Ele precisa decidi-lo antes."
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
			aceitarSimulacao: 'oculto',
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
			aceitarSimulacao: 'oculto',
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
 * A aba Financiamento (teste de 28/09), aguardando a assinatura (task 03): os dados do processo, o PDF da
 * simulação e as ações do corretor, com o "Enviar formulário assinado" da task 88. Sem frame no pen: é o painel da lateral da Jornada sozinho na aba.
 */
export const AbaFinanciamento: StoryObj<typeof NegociacaoDoCorretor> = {
	args: {
		...Padrao.args,
		abaAtiva: 'FINANCIAMENTO',
		financiamento: [
			{ rotulo: 'Correspondente', valor: 'Rodrigo Caldas' },
			{ rotulo: 'Situação', valor: 'Aguardando assinatura' },
			{ rotulo: 'Parcela estimada', valor: 'R$ 1.847' },
			{ rotulo: 'Entrada', valor: 'R$ 42.000' },
			{ rotulo: 'Assinatura', valor: 'formulário liberado em 02/10 · entrevista a fazer' },
			{ rotulo: 'Última atualização', valor: '02/10 · há 6 dias' },
		],
		pendencia: null,
		pdfDaSimulacao: {},
		acoes: {
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: 'oculto',
			registrarContrato: false,
			baixarFormulario: true,
			registrarEntrevista: true,
			// task 88: com o formulário liberado, o corretor sobe o PDF assinado
			registrarAssinado: true,
		},
		aoBaixarFormulario: () => {},
		aoEnviarAssinado: () => {},
	},
}

/** A aba Financiamento sem processo e com pendência: o texto à esquerda e o botão ao lado (task 90). */
export const AbaFinanciamentoSemProcesso: StoryObj<typeof NegociacaoDoCorretor> = {
	args: {
		...Padrao.args,
		abaAtiva: 'FINANCIAMENTO',
		financiamento: null,
		acoes: {
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'ligado',
			aceitarSimulacao: 'oculto',
			registrarContrato: false,
		},
	},
}

/**
 * As abas Negociação do cliente na visão do Gerente (D05): só leitura, decisão 11 do Hub sem admin.
 * Sem frame no pen: é a B08 embutida sem os botões da barra e das pendências.
 */
export const NaVisaoDoGerente: StoryObj<typeof NegociacaoDoCorretor> = {
	name: 'D05 · Aba Negociação do cliente (Gerente, só leitura)',
	args: {
		...ComSimulacaoPronta.args,
		embutido: true,
		somenteLeitura: true,
		acoes: {
			trocar: 'oculto',
			cancelar: 'oculto',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: 'oculto',
			registrarContrato: false,
		},
	},
}

/** Os passos da jornada com o contrato assinado: a entrega é o que falta. */
const PASSOS_NO_CONTRATO = (Padrao.args?.passos ?? []).map(p =>
	p.titulo === 'Financiamento em andamento'
		? { ...p, detalhe: 'com Rodrigo Caldas de 23/08 a 20/09', estado: 'feito' as const }
		: p.titulo === 'Contrato assinado'
			? { ...p, detalhe: '20/09', estado: 'atual' as const }
			: p,
)

/**
 * Contrato assinado, como a API devolve depois de registrá-lo: o processo encerrou e o painel diz
 * onde a negociação está. O "Atualizar etapa" da navbar abre a confirmação da entrega (task 12).
 */
const NO_CONTRATO: StoryObj<typeof NegociacaoDoCorretor>['args'] = {
	...ContratoAssinado.args,
	acoes: {
		trocar: 'oculto',
		cancelar: 'oculto',
		avisarDesistencia: true,
		sinalizarDocumentacao: 'oculto',
		aceitarSimulacao: 'oculto',
		registrarContrato: false,
		registrarEntrega: true,
	},
	passos: PASSOS_NO_CONTRATO,
	financiamento: null,
	semProcesso: 'Contrato assinado.',
	pendencia: null,
	aoAtualizarEtapa: () => {},
}

/** Task 12 do backlog · Confirmar entrega do imóvel, sobre a B08 em contrato assinado. Sem nó no pen. */
export const ConfirmandoEntrega: StoryObj<typeof NegociacaoDoCorretor> = {
	args: { ...NO_CONTRATO, dialogo: <DialogoDeEntrega subtitulo={SUBTITULO} /> },
}

/** O clique no ar: o botão gira, Cancelar e Esc esperam o fim. */
export const RegistrandoEntrega: StoryObj<typeof NegociacaoDoCorretor> = {
	args: { ...NO_CONTRATO, dialogo: <DialogoDeEntrega subtitulo={SUBTITULO} registrando /> },
}

/** O erro da API fica no diálogo, que não fecha. */
export const EntregaComErro: StoryObj<typeof NegociacaoDoCorretor> = {
	args: {
		...NO_CONTRATO,
		dialogo: (
			<DialogoDeEntrega
				subtitulo={SUBTITULO}
				erro="A unidade desta negociação não está reservada, e a entrega não pode ser registrada. Avise o Gerente."
			/>
		),
	},
}

/** Na aba Negociação do cliente (B16), sem navbar: a entrega vira botão na barra da aba. */
export const ContratoAssinadoNoCliente: StoryObj<typeof NegociacaoDoCorretor> = {
	name: 'B16 · Aba Negociação em contrato assinado',
	args: { ...NO_CONTRATO, embutido: true },
}

/** Depois da entrega: o estado final, sem ação que escreva, e o aviso verde da confirmação. */
export const ImovelEntregue: StoryObj<typeof NegociacaoDoCorretor> = {
	args: {
		...NO_CONTRATO,
		etapa: rotuloNoCabecalho('ENTREGUE', SITUACAO_NEGOCIACAO.ENTREGUE),
		acoes: {
			trocar: 'oculto',
			cancelar: 'oculto',
			avisarDesistencia: false,
			sinalizarDocumentacao: 'oculto',
			aceitarSimulacao: 'oculto',
			registrarContrato: false,
			registrarEntrega: false,
		},
		passos: PASSOS_NO_CONTRATO.map(p =>
			p.titulo === 'Contrato assinado'
				? { ...p, estado: 'feito' as const }
				: p.titulo === 'Imóvel entregue'
					? { ...p, detalhe: '29/09', estado: 'feito' as const }
					: p,
		),
		semProcesso: 'Imóvel entregue.',
		aoAtualizarEtapa: undefined,
		dicaDaEtapa: 'O imóvel já foi entregue',
		aviso: <AvisoFlutuante texto="Entrega registrada. A negociação foi concluída." aoSumir={() => {}} />,
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B08} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof NegociacaoDoCorretor> = {
	args: CancelandoNegociacao.args,
	parameters: { movimento: true },
}
