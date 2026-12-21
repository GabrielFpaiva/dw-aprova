import { caracteresDaCondicao, textoLongo } from './analiseDeCredito'
import { chamarApi, ErroDaApi } from './api'
import { mensagemDoErro } from './errosDaNegociacao'
import { textoSemReleitura } from './negociacaoDoCliente'

/**
 * O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12): `POST /forcar-etapa`, na API o
 * `ForcarEtapa`. A API decide os destinos (`forcar` nas leituras da C02 e da A06) e o que se pula ou desfaz; aqui
 * fica o texto que o diálogo mostra antes de ela confirmar, espelho das regras de `ProcessoCaixa.forcarEtapa`.
 */
export type EntidadeDoForcar = 'lead' | 'negociacao' | 'processo_caixa'
export type DirecaoDoForcar = 'AVANCAR' | 'VOLTAR'

/** O motivo, aparado, como o da API (`MOTIVO_DO_FORCAR`). */
export const MOTIVO_DO_FORCAR = { minimo: 1, maximo: 500 } as const

/** As linhas de cada entidade, na ordem; o rótulo é o das telas (C02, A06, B02). */
const LINHA: Record<EntidadeDoForcar, readonly { etapa: string; rotulo: string }[]> = {
	processo_caixa: [
		{ etapa: 'DOCUMENTOS_RECEBIDOS', rotulo: 'Documentos recebidos' },
		{ etapa: 'ANALISE_CREDITO', rotulo: 'Análise de crédito' },
		{ etapa: 'SIMULACAO', rotulo: 'Simulação' },
		{ etapa: 'AGUARDANDO_ASSINATURA', rotulo: 'Aguardando assinatura' },
		{ etapa: 'DOCUMENTACAO_ENVIADA', rotulo: 'Documentação enviada' },
		{ etapa: 'EM_ANALISE', rotulo: 'Em análise' },
		{ etapa: 'INCONFORME', rotulo: 'Não está em conformidade' },
		{ etapa: 'CONFORME', rotulo: 'Conformidade' },
	],
	negociacao: [
		{ etapa: 'INICIADA', rotulo: 'Negociação iniciada' },
		{ etapa: 'FINANCIAMENTO_EM_ANDAMENTO', rotulo: 'Financiamento em andamento' },
		{ etapa: 'CONTRATO_ASSINADO', rotulo: 'Contrato assinado' },
	],
	lead: [
		{ etapa: 'NOVO', rotulo: 'Novo' },
		{ etapa: 'CONTATO_PENDENTE', rotulo: 'Contato pendente' },
		{ etapa: 'CONTATO_REALIZADO', rotulo: 'Contato realizado' },
		{ etapa: 'EM_AVALIACAO', rotulo: 'Em avaliação' },
	],
}

export function rotuloDaEtapaForcada(entidade: EntidadeDoForcar, etapa: string): string {
	return LINHA[entidade].find(e => e.etapa === etapa)?.rotulo ?? etapa
}

/** As opções do seletor de destino, com o rótulo das telas. */
export function opcoesDoDestino(entidade: EntidadeDoForcar, destinos: readonly string[]) {
	return destinos.map(valor => ({ valor, rotulo: rotuloDaEtapaForcada(entidade, valor) }))
}

const posicao = (entidade: EntidadeDoForcar, etapa: string) => {
	// a correção pedida pelo banco fica entre a análise e a conformidade, como na API (`posicaoNaLinha`)
	if (entidade === 'processo_caixa' && etapa === 'INCONFORME')
		return LINHA.processo_caixa.findIndex(e => e.etapa === 'EM_ANALISE') + 0.5
	return LINHA[entidade].findIndex(e => e.etapa === etapa)
}

export interface PreviaDoForcar {
	direcao: DirecaoDoForcar
	/** As etapas puladas, que ficam como feitas por fora (no avanço) ou deixam de valer (na volta). */
	puladas: string[]
	/** O que mais muda, em frases curtas, para ela ler antes de confirmar. */
	efeitos: string[]
}

/**
 * O que o forçar vai fazer, para o diálogo mostrar: as puladas e o que se preenche ou se desfaz. Espelho de
 * `ProcessoCaixa.forcarEtapa` e do `ForcarEtapa` da API; a confirmação é da API.
 */
export function previaDoForcar(entidade: EntidadeDoForcar, de: string, para: string): PreviaDoForcar | null {
	const daqui = posicao(entidade, de)
	const ali = posicao(entidade, para)
	if (daqui < 0 || ali < 0 || daqui === ali) return null
	const direcao: DirecaoDoForcar = ali > daqui ? 'AVANCAR' : 'VOLTAR'
	const [menor, maior] = direcao === 'AVANCAR' ? [daqui, ali] : [ali, daqui]
	const puladas = LINHA[entidade]
		.filter(e => e.etapa !== 'INCONFORME')
		.filter(e => {
			const p = posicao(entidade, e.etapa)
			return p > menor && p < maior
		})
		.map(e => e.rotulo)
	return { direcao, puladas, efeitos: efeitosDoForcar(entidade, direcao, de, para) }
}

function efeitosDoForcar(
	entidade: EntidadeDoForcar,
	direcao: DirecaoDoForcar,
	de: string,
	para: string,
): string[] {
	if (entidade === 'negociacao') {
		if (direcao === 'VOLTAR') return ['A negociação volta ao início. Nada é apagado.']
		const efeitos = ['O processo de financiamento é aberto, se ainda não houver, mesmo sem correspondente.']
		if (para === 'CONTRATO_ASSINADO')
			efeitos.push(
				'O processo vai à conformidade, o financeiro é aberto e o contrato é registrado: a venda fica gravada e a unidade, reservada.',
			)
		return efeitos
	}
	if (entidade === 'lead') return []
	const p = (etapa: string) => posicao('processo_caixa', etapa)
	if (direcao === 'AVANCAR') {
		const efeitos: string[] = []
		if (p(para) >= p('AGUARDANDO_ASSINATURA') && p(de) < p('AGUARDANDO_ASSINATURA'))
			efeitos.push('O aceite da simulação fica registrado com o seu nome e a hora de agora.')
		if (p(para) >= p('DOCUMENTACAO_ENVIADA') && p(de) < p('DOCUMENTACAO_ENVIADA'))
			efeitos.push(
				'Se a segunda leva não estiver aprovada no Hub, fica marcado: documentos conferidos por fora.',
			)
		if (para === 'CONFORME') efeitos.push('O financeiro da venda é aberto, como na conformidade do banco.')
		return efeitos
	}
	const efeitos: string[] = []
	if (p(para) < p('AGUARDANDO_ASSINATURA') && p(de) >= p('AGUARDANDO_ASSINATURA'))
		efeitos.push('Os marcos da assinatura (aceite, formulário, entrevista e assinado) deixam de valer.')
	if (p(para) < p('DOCUMENTACAO_ENVIADA') && p(de) >= p('DOCUMENTACAO_ENVIADA'))
		efeitos.push('O protocolo e a data do envio ao banco deixam de valer.')
	efeitos.push('Documentos aprovados continuam aprovados, e nenhum arquivo nem histórico é apagado.')
	return efeitos
}

/**
 * O resultado da análise de crédito feita por fora: o processo sem análise gravada que chega à própria análise
 * precisa dele (o `CHECK` da etapa); mais à frente, é opcional e preenche a análise.
 */
export function pedeResultadoDoCredito(
	entidade: EntidadeDoForcar,
	para: string,
	temCredito: boolean,
): 'obrigatorio' | 'opcional' | null {
	if (entidade !== 'processo_caixa' || temCredito || para === '') return null
	const p = (etapa: string) => posicao('processo_caixa', etapa)
	if (para === 'ANALISE_CREDITO') return 'obrigatorio'
	return p(para) > p('ANALISE_CREDITO') ? 'opcional' : null
}

export const OPCOES_DO_CREDITO_FORCADO = [
	{ valor: 'APROVADO_30', rotulo: 'Aprovado · 30% do imóvel' },
	{ valor: 'APROVADO_25', rotulo: 'Aprovado · 25% do imóvel' },
] as const
export type ResultadoDoCreditoForcado = (typeof OPCOES_DO_CREDITO_FORCADO)[number]['valor']

export interface DigitadoDoForcar {
	para: string
	motivo: string
	resultadoDoCredito: ResultadoDoCreditoForcado | ''
}

/** Confere o diálogo antes de chamar a API: destino, motivo de 1 a 500 caracteres e o crédito quando obrigatório. */
export function conferirForcar(
	entidade: EntidadeDoForcar,
	id: string,
	digitado: DigitadoDoForcar,
	temCredito: boolean,
):
	| { erro: string }
	| {
			corpo: {
				entidade: EntidadeDoForcar
				id: string
				para: string
				motivo: string
				resultadoDoCredito?: ResultadoDoCreditoForcado
			}
	  } {
	if (!digitado.para) return { erro: 'Escolha a etapa de destino.' }
	const motivo = digitado.motivo.trim()
	if (caracteresDaCondicao(motivo) < MOTIVO_DO_FORCAR.minimo) return { erro: 'Escreva o motivo.' }
	const longo = textoLongo(motivo, MOTIVO_DO_FORCAR.maximo, ' no motivo')
	if (longo) return { erro: longo }
	const credito = pedeResultadoDoCredito(entidade, digitado.para, temCredito)
	if (credito === 'obrigatorio' && !digitado.resultadoDoCredito)
		return { erro: 'Escolha o resultado da análise de crédito feita por fora.' }
	return {
		corpo: {
			entidade,
			id,
			para: digitado.para,
			motivo,
			...(credito && digitado.resultadoDoCredito ? { resultadoDoCredito: digitado.resultadoDoCredito } : {}),
		},
	}
}

export function forcarEtapa(corpo: Extract<ReturnType<typeof conferirForcar>, { corpo: unknown }>['corpo']) {
	return chamarApi<{
		de: string
		para: string
		direcao: DirecaoDoForcar
		puladas: string[]
		desfeitos: string[]
	}>('/forcar-etapa', { metodo: 'POST', corpo })
}

const MENSAGEM: Record<string, string> = {
	ETAPA_DE_DESTINO_INVALIDA: 'Essa etapa não é destino daqui. A tela já foi atualizada.',
	FORCAR_DE_ETAPA_ENCERRADA: 'Esta etapa já está encerrada e não muda por aqui. A tela já foi atualizada.',
	VOLTA_APAGARIA_ANALISE_DE_CREDITO:
		'Voltar aos documentos apagaria a análise de crédito registrada. Volte até a análise, no máximo.',
	VOLTA_APAGARIA_VENDA: 'Depois do contrato a negociação não volta: a venda gravada seria apagada.',
	VOLTA_COM_PROCESSO_VIVO: 'Com o processo de financiamento em andamento, a negociação não volta ao início.',
	CREDITO_OBRIGATORIO: 'Escolha o resultado da análise de crédito feita por fora.',
	ANALISE_DE_CREDITO_INVALIDA: 'Só o crédito aprovado leva o processo adiante por aqui.',
	CORRECAO_EM_ABERTO: 'Há correção aberta com o corretor. Marque-a como feita antes da conformidade.',
	PROCESSO_JA_ABERTO: 'Outro processo de financiamento foi aberto agora. A tela já foi atualizada.',
}

/** Os erros que dizem que a tela está velha: ela relê. */
export const FORCAR_COM_TELA_VELHA = new Set([
	'ETAPA_DE_DESTINO_INVALIDA',
	'FORCAR_DE_ETAPA_ENCERRADA',
	'PROCESSO_JA_ABERTO',
	'TRANSICAO_DE_PROCESSO_INVALIDA',
	'TRANSICAO_DE_NEGOCIACAO_INVALIDA',
	'NEGOCIACAO_ENCERRADA',
])

/**
 * O texto da recusa. `relida`: a tela velha releu de fato (`recarregarComResultado`). Sem a releitura, o texto não diz
 * que a tela foi atualizada e manda atualizar a página (revisão antes da PR, o molde da #322).
 */
export function mensagemDoErroDoForcar(erro: unknown, relida = true): string {
	const texto =
		erro instanceof ErroDaApi && erro.codigo && MENSAGEM[erro.codigo]
			? (MENSAGEM[erro.codigo] as string)
			: mensagemDoErro(erro)
	if (relida || !(erro instanceof ErroDaApi && erro.codigo && FORCAR_COM_TELA_VELHA.has(erro.codigo)))
		return texto
	return textoSemReleitura(texto.replace(' A tela já foi atualizada.', ''), false)
}

/** O aviso verde depois do forçar: o corretor e o correspondente do caso foram avisados. */
export function avisoDoForcar(direcao: DirecaoDoForcar, entidade: EntidadeDoForcar, para: string): string {
	const rotulo = rotuloDaEtapaForcada(entidade, para)
	return `${direcao === 'AVANCAR' ? 'Avançado' : 'Voltado'} para ${rotulo}. O corretor e o correspondente do caso foram avisados.`
}
