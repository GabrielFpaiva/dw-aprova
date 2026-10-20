import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { type EventoDoHistoricoLido, montarHistoricoDosDocumentos } from '@/lib/hub/historicoDosDocumentos'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { DocumentosDoCliente } from './Documentos'

const meta: Meta<typeof DocumentosDoCliente> = {
	title: 'Hub/Corretor/B09 Documentos',
	component: DocumentosDoCliente,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof DocumentosDoCliente> = {
	parameters: { fidelity: { pen: 'UpAcZ', kind: 'screens' } },
	args: {
		telefone: '83999994821',
		iniciais: 'MS',
		cliente: 'Ana Paula Santos',
		resumo: '7 de 9 aprovados pelo correspondente',
		prazo: 'Acesso ativo enquanto a negociação estiver aberta',
		limiteDeArquivoMb: 10,
		anexo: null,
		renda: { rotulo: 'Formal · R$ 4.200,00', leva: 'Formal pede dois contracheques na primeira leva.' },
		arquivo: null,
		historico: { aberto: false, grupos: null, aoAlternar: () => {} },
		documentos: [
			{
				chave: 'RG_CPF',
				tipo: 'RG_CPF',
				nome: 'Documento de identidade (RG, CPF ou carteira de motorista)',
				detalhe: 'Enviado no app · aprovado por Rodrigo Caldas em 14/08',
				situacao: 'APROVADO',
				acao: 'Abrir',
			},
			{
				chave: 'COMPROVANTE_RENDA',
				tipo: 'COMPROVANTE_RENDA',
				nome: 'Comprovante de renda',
				detalhe: 'Enviado no app · aprovado em 14/08',
				situacao: 'APROVADO',
				acao: 'Abrir',
			},
			{
				chave: 'CERTIDAO_ESTADO_CIVIL',
				tipo: 'CERTIDAO_ESTADO_CIVIL',
				nome: 'Certidão de estado civil',
				detalhe: 'Recebido por WhatsApp · anexado por você em 20/08',
				situacao: 'APROVADO',
				acao: 'Abrir',
			},
			{
				chave: 'COMPROVANTE_RESIDENCIA',
				tipo: 'COMPROVANTE_RESIDENCIA',
				nome: 'Comprovante de residência',
				detalhe: 'Devolvido: ilegível · peça um novo ao cliente',
				situacao: 'CORRIGIR',
				acao: 'Anexar',
			},
			{
				chave: 'EXTRATO_BANCARIO',
				tipo: 'EXTRATO_BANCARIO',
				nome: 'Extrato bancário',
				detalhe: 'Aguardando envio do cliente',
				situacao: 'PENDENTE',
				acao: 'Anexar',
			},
			{
				chave: 'CERTIDAO_NASCIMENTO',
				tipo: 'CERTIDAO_NASCIMENTO',
				nome: 'Certidão de nascimento',
				detalhe: 'Negociação anterior encerrada em 02/08 · acesso expirou em 01/09',
				situacao: 'SEM_ACESSO',
				acao: 'Pedir acesso ao Gerente',
			},
		],
	},
}

/**
 * Negociação já encerrada: o selo mostra a data real em que o acesso termina, gravada no
 * encerramento com o prazo da G05 daquele instante. Sem régua: o pen desenha só a aberta.
 */
/**
 * Task 89: o documento fora da lista — um pedido pendente e um anexado, depois das levas, e o botão de
 * pedir outro embaixo. Fora da régua: o pen não desenha o documento personalizado.
 */
/**
 * Task 105: o estado civil decide a certidão da segunda leva. Sem `parameters.fidelity`: o painel ainda não
 * tem nó no pen, e o Gabriel aprova o desenho antes.
 */
export const ComEstadoCivil: StoryObj<typeof DocumentosDoCliente> = {
	args: {
		...Padrao.args,
		estadoCivil: {
			rotulo: 'Casado(a)',
			leva: 'A segunda leva pede a certidão de estado civil: a de casamento, com a averbação do divórcio ou do óbito quando houver.',
			aoDeclarar: () => {},
		},
	},
}

export const SemEstadoCivil: StoryObj<typeof DocumentosDoCliente> = {
	args: { ...Padrao.args, estadoCivil: { rotulo: null, aoDeclarar: () => {} } },
}

export const ComDocumentoPersonalizado: StoryObj<typeof DocumentosDoCliente> = {
	args: {
		...Padrao.args,
		documentos: [
			...(Padrao.args?.documentos ?? []),
			{
				chave: 'vaga:v1',
				tipo: 'vaga:v1',
				nome: 'Declaração do empregador',
				detalhe: 'Com o salário de setembro, assinada pelo RH · pedido por Rodrigo Caldas em 08/10',
				situacao: 'PENDENTE',
				acao: 'Anexar',
			},
			{
				chave: 'vaga:v2',
				tipo: 'vaga:v2',
				nome: 'Certidão de casamento atualizada',
				detalhe: 'Recebido por WhatsApp · anexado por você em 08/10 · aguardando o correspondente',
				situacao: 'EM_REVISAO',
				acao: 'Abrir',
			},
		],
		aoPedirOutro: () => {},
	},
}

export const NegociacaoEncerrada: StoryObj<typeof DocumentosDoCliente> = {
	name: 'B09 · Negociação encerrada, acesso até a data',
	args: { ...Padrao.args, prazo: 'Acesso até 25/10' },
}

const RODRIGO = { autor: { nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' }, autorTipo: 'USUARIO' as const }
const VOCE = {
	autor: { nome: 'Marina Souza', papel: 'CORRETOR' },
	autorTipo: 'USUARIO' as const,
	doLeitor: true,
}

/**
 * A trilha fixa da story: o comprovante devolvido e reanexado, o RG do app aprovado e aberto, e os dois
 * contracheques da renda formal, cada um na sua vaga — um aprovado, o outro devolvido.
 */
const TRILHA: EventoDoHistoricoLido[] = [
	['RG_CPF', 'd1', 'ENVIADO_NO_APP', '2026-08-12T12:40:00Z', { autor: null, autorTipo: 'CLIENTE' as const }],
	['RG_CPF', 'd1', 'APROVADO', '2026-08-14T13:05:00Z', RODRIGO],
	['COMPROVANTE_RESIDENCIA', 'd2', 'ANEXADO', '2026-08-20T14:10:00Z', VOCE],
	[
		'COMPROVANTE_RESIDENCIA',
		'd2',
		'CORRECAO_SOLICITADA',
		'2026-08-21T11:30:00Z',
		{ ...RODRIGO, motivo: 'Foto do RG ilegível' },
	],
	['COMPROVANTE_RESIDENCIA', 'd3', 'ANEXADO', '2026-08-22T09:15:00Z', VOCE],
	['RG_CPF', 'd1', 'BAIXADO', '2026-08-23T10:00:00Z', { ...VOCE, finalidade: 'ENVIAR_CAIXA' as const }],
	['CONTRACHEQUE', 'c1', 'ANEXADO', '2026-08-18T12:00:00Z', VOCE],
	['CONTRACHEQUE', 'c2', 'ANEXADO', '2026-08-18T12:05:00Z', VOCE],
	['CONTRACHEQUE', 'c1', 'APROVADO', '2026-08-19T13:00:00Z', RODRIGO],
	['CONTRACHEQUE', 'c2', 'CORRECAO_SOLICITADA', '2026-08-19T13:10:00Z', { ...RODRIGO, motivo: 'Mês errado' }],
].map(([tipo, documentoId, evento, em, quem], i) => ({
	id: `e${i}`,
	documentoId: documentoId as string,
	// o reanexo do comprovante segue na vaga do devolvido; o resto abre a sua
	vaga: documentoId === 'd3' ? 'd2' : (documentoId as string),
	tipo: tipo as string,
	tentativa: 1,
	evento: evento as EventoDoHistoricoLido['evento'],
	em: new Date(em as string),
	doLeitor: false,
	motivo: null,
	finalidade: null,
	...(quem as Partial<EventoDoHistoricoLido>),
})) as EventoDoHistoricoLido[]

const NOME_DA_STORY: Record<string, string> = {
	RG_CPF: 'Documento de identidade (RG, CPF ou carteira de motorista)',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
	CONTRACHEQUE: 'Contracheque',
}

/**
 * O "Ver histórico" aberto (task 14): a lista vira a linha do tempo, no mesmo painel. Sem régua — o
 * pen só desenha o link (ZfHUF), não o histórico; o desenho segue o histórico do atendimento (A16).
 */
export const HistoricoAberto: StoryObj<typeof DocumentosDoCliente> = {
	name: 'B09 · Histórico dos documentos',
	args: {
		...Padrao.args,
		historico: {
			aberto: true,
			grupos: montarHistoricoDosDocumentos(TRILHA, tipo => NOME_DA_STORY[tipo] ?? tipo),
			aoAlternar: () => {},
		},
	},
}

/**
 * O histórico com documentos fora do alcance (negociação encerrada com o prazo vencido): a nota avisa
 * que eles não aparecem, em vez de os grupos sumirem calados (revisar-pr da #150).
 */
export const HistoricoComDocumentosForaDoAlcance: StoryObj<typeof DocumentosDoCliente> = {
	name: 'B09 · Histórico com documentos fora do alcance',
	args: {
		...Padrao.args,
		historico: {
			aberto: true,
			grupos: montarHistoricoDosDocumentos(TRILHA, tipo => NOME_DA_STORY[tipo] ?? tipo),
			foraDoAlcance: 2,
			aoAlternar: () => {},
		},
	},
}

const TIPOS_PARA_ANEXAR = [
	{ valor: 'COMPROVANTE_RESIDENCIA', rotulo: 'Comprovante de residência' },
	{ valor: 'EXTRATO_BANCARIO', rotulo: 'Extrato bancário' },
]

/**
 * O "Anexar" da linha do comprovante: o modal com o tipo fixo e o arquivo já escolhido.
 * O frame B09.1, da task 36, mede o modal sobre a B09 com a renda na lateral.
 */
export const AnexarNoModal: StoryObj<typeof DocumentosDoCliente> = {
	parameters: { fidelity: { pen: 'A9mrx', kind: 'screens' } },
	name: 'B09.1 · Anexar documento (modal)',
	args: {
		...Padrao.args,
		arquivo: 'comprovante-residencia-ana.pdf',
		anexo: {
			fixo: { valor: 'COMPROVANTE_RESIDENCIA', nome: 'Comprovante de residência' },
			tipos: TIPOS_PARA_ANEXAR,
			escolhido: 'COMPROVANTE_RESIDENCIA',
			nota: 'O correspondente é avisado assim que você anexar.',
		},
	},
}

/** O "Anexar documento" da navbar: sem linha, o corretor escolhe entre os tipos que aceitam anexo. */
export const AnexarPelaNavbar: StoryObj<typeof DocumentosDoCliente> = {
	name: 'B09.1 · Anexar pela navbar (escolher o tipo)',
	args: {
		...Padrao.args,
		anexo: {
			fixo: null,
			tipos: TIPOS_PARA_ANEXAR,
			escolhido: null,
			nota: 'O correspondente é avisado assim que você anexar.',
		},
	},
}

/** Enquanto envia: "Anexando…" com o anel girando, e o modal não fecha. */
export const Anexando: StoryObj<typeof DocumentosDoCliente> = {
	name: 'B09.1 · Anexando',
	args: { ...AnexarNoModal.args, anexando: true },
}

/** Depois de anexar: o modal fechou, a linha está em revisão e o aviso sobe embaixo. */
export const Anexado: StoryObj<typeof DocumentosDoCliente> = {
	parameters: { fidelity: { pen: 'QaeNe', kind: 'screens' } },
	name: 'B09.2 · Documento anexado (aviso)',
	args: {
		...Padrao.args,
		documentos: (Padrao.args?.documentos ?? []).map(d =>
			d.tipo === 'COMPROVANTE_RESIDENCIA'
				? {
						...d,
						detalhe: 'Recebido por WhatsApp · anexado por você em 28/09 · aguardando o correspondente',
						situacao: 'EM_REVISAO' as const,
						acao: 'Abrir',
					}
				: d,
		),
		aviso: { texto: 'Comprovante de residência anexado. O correspondente foi avisado.', chave: 1 },
	},
}

/**
 * A aba Documentos do cliente na visão do Gerente (D05): só leitura, decisão 11 do Hub sem admin. Sem
 * frame no pen: é a B09 embutida sem o que escreve, e a linha sem documento fica sem ação.
 */
export const NaVisaoDoGerente: StoryObj<typeof DocumentosDoCliente> = {
	name: 'D05 · Aba Documentos do cliente (Gerente, só leitura)',
	args: {
		...Padrao.args,
		embutido: true,
		somenteLeitura: true,
		renda: { rotulo: 'Formal · R$ 4.200,00', leva: 'Formal pede dois contracheques na primeira leva.' },
		documentos: (Padrao.args?.documentos ?? []).map(d =>
			d.situacao === 'APROVADO'
				? { ...d, detalhe: d.detalhe.replace('por você', 'pelo corretor') }
				: { ...d, acao: undefined },
		),
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B09} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof DocumentosDoCliente> = {
	args: AnexarNoModal.args,
	parameters: { movimento: true },
}
