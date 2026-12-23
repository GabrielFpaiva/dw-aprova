import { caracteresDaCondicao, textoLongo } from './analiseDeCredito'
import { chamarApi, ErroDaApi } from './api'
import { PROTOCOLO_MAXIMO } from './envioAoBanco'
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
	/**
	 * O protocolo do envio feito por fora, opcional (decisão do Gabriel na revisão da #441, 22/12): o avanço que passa pelo
	 * envio grava a data de agora sozinho; o protocolo vai se ela tiver, e senão se completa depois na C02.
	 */
	protocolo: string
}

export function digitadoVazio(): DigitadoDoForcar {
	return { para: '', motivo: '', resultadoDoCredito: '', protocolo: '' }
}

/** Quem o forçar avisa, como a API calcula (`avisados` nas leituras da C02, da A06 e da A02). */
export type AvisadoDoForcar = 'CORRETOR' | 'CORRESPONDENTE'

/**
 * O `forcar` das leituras da gerente. `pedemEnvio` e `avisados` são da revisão da #441: a API de antes não manda, e
 * sem eles o diálogo não pede o envio nem diz quem é avisado (não afirma aviso que não sabe).
 */
export interface DestinosDoForcar {
	avancar: string[]
	voltar: string[]
	pedemEnvio?: string[]
	avisados?: AvisadoDoForcar[]
	/** Por que não há destino (segunda revisão da #441): a correção aberta com o corretor. Ausente sem bloqueio. */
	bloqueio?: 'CORRECAO_EM_ABERTO'
}

/**
 * O porquê dos destinos que faltam, na tela da gerente (segunda revisão da #441). A C02 tem o "Corrigido" ao lado; a A06
 * leva ao processo, onde ele está.
 */
export const BLOQUEIO_DO_FORCAR: Record<NonNullable<DestinosDoForcar['bloqueio']>, string> = {
	CORRECAO_EM_ABERTO:
		'Há correção aberta com o corretor: enquanto ela estiver aberta, a etapa do processo não muda por "Avançar para…" nem por "Voltar para…". Marque "Corrigido" quando ela estiver feita.',
}

/**
 * O que a tela mostrava quando o diálogo abriu (revisão da #441): a etapa e a direção vão no corpo, e a API recusa
 * com `ETAPA_MUDOU` se a etapa gravada já for outra, em vez de transformar o avanço numa volta.
 */
export interface TelaDoForcar {
	de: string
	direcao: DirecaoDoForcar
	/** A análise de crédito já gravada: sem ela, o destino na análise pede o resultado feito por fora. */
	temCredito: boolean
	/** Os destinos que chegam ao envio sem envio registrado: gravam a data de agora e aceitam o protocolo (opcional). */
	pedemEnvio: readonly string[]
}

export function pedeEnvioForcado(tela: Pick<TelaDoForcar, 'direcao' | 'pedemEnvio'>, para: string): boolean {
	return tela.direcao === 'AVANCAR' && para !== '' && tela.pedemEnvio.includes(para)
}

export interface CorpoDoForcar {
	entidade: EntidadeDoForcar
	id: string
	de: string
	direcao: DirecaoDoForcar
	para: string
	motivo: string
	resultadoDoCredito?: ResultadoDoCreditoForcado
	protocolo?: string
}

/**
 * Confere o diálogo antes de chamar a API: destino, motivo de 1 a 500 caracteres, o crédito quando obrigatório e, no
 * avanço que passa pelo envio sem envio registrado, o protocolo, se ela escreveu (até 200 caracteres, como o envio).
 */
export function conferirForcar(
	entidade: EntidadeDoForcar,
	id: string,
	digitado: DigitadoDoForcar,
	tela: TelaDoForcar,
): { erro: string; campo?: 'protocolo' } | { corpo: CorpoDoForcar } {
	if (!digitado.para) return { erro: 'Escolha a etapa de destino.' }
	const credito = pedeResultadoDoCredito(entidade, digitado.para, tela.temCredito)
	if (credito === 'obrigatorio' && !digitado.resultadoDoCredito)
		return { erro: 'Escolha o resultado da análise de crédito feita por fora.' }
	const protocolo = pedeEnvioForcado(tela, digitado.para) ? digitado.protocolo.trim() : ''
	if (protocolo.length > PROTOCOLO_MAXIMO)
		return { erro: `O protocolo tem no máximo ${PROTOCOLO_MAXIMO} caracteres.`, campo: 'protocolo' }
	const motivo = digitado.motivo.trim()
	if (caracteresDaCondicao(motivo) < MOTIVO_DO_FORCAR.minimo) return { erro: 'Escreva o motivo.' }
	const longo = textoLongo(motivo, MOTIVO_DO_FORCAR.maximo, ' no motivo')
	if (longo) return { erro: longo }
	return {
		corpo: {
			entidade,
			id,
			de: tela.de,
			direcao: tela.direcao,
			para: digitado.para,
			motivo,
			...(credito && digitado.resultadoDoCredito ? { resultadoDoCredito: digitado.resultadoDoCredito } : {}),
			...(protocolo ? { protocolo } : {}),
		},
	}
}

export function forcarEtapa(corpo: CorpoDoForcar) {
	return chamarApi<{
		de: string
		para: string
		direcao: DirecaoDoForcar
		puladas: string[]
		desfeitos: string[]
	}>('/forcar-etapa', { metodo: 'POST', corpo })
}

const MENSAGEM: Record<string, string> = {
	ETAPA_MUDOU:
		'A etapa mudou enquanto a tela estava aberta. A tela já foi atualizada: confira antes de tentar de novo.',
	PROTOCOLO_INVALIDO: 'Confira o protocolo: de 1 a 200 caracteres.',
	PROTOCOLO_JA_USADO:
		'Esse protocolo já está registrado em outro processo. Confira o número que o banco deu.',
	ETAPA_DE_DESTINO_INVALIDA: 'Essa etapa não é destino daqui. A tela já foi atualizada.',
	FORCAR_DE_ETAPA_ENCERRADA: 'Esta etapa já está encerrada e não muda por aqui. A tela já foi atualizada.',
	VOLTA_APAGARIA_ANALISE_DE_CREDITO:
		'Voltar aos documentos apagaria a análise de crédito registrada. Volte até a análise, no máximo.',
	VOLTA_APAGARIA_VENDA: 'Depois do contrato a negociação não volta: a venda gravada seria apagada.',
	VOLTA_COM_PROCESSO_VIVO: 'Com o processo de financiamento em andamento, a negociação não volta ao início.',
	CREDITO_OBRIGATORIO: 'Escolha o resultado da análise de crédito feita por fora.',
	ANALISE_DE_CREDITO_INVALIDA: 'Só o crédito aprovado leva o processo adiante por aqui.',
	CORRECAO_EM_ABERTO:
		'Há correção aberta com o corretor. Marque "Corrigido" no processo antes de mudar a etapa. A tela já foi atualizada.',
	PROCESSO_JA_ABERTO: 'Outro processo de financiamento foi aberto agora. A tela já foi atualizada.',
}

/** Os erros que dizem que a tela está velha: ela relê. */
export const FORCAR_COM_TELA_VELHA = new Set([
	'ETAPA_MUDOU',
	// a tela não oferecia destino com a correção aberta (segunda revisão da #441): se chegou, ela abriu depois
	'CORRECAO_EM_ABERTO',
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

/**
 * Quem é avisado, por extenso, ou `null` quando ninguém é (revisão da #441): a tela diz só quem a API de fato avisa,
 * sem o correspondente que o processo não tem nem quem está inativo.
 */
export function quemEAvisado(avisados: readonly AvisadoDoForcar[]): string | null {
	const corretor = avisados.includes('CORRETOR')
	const correspondente = avisados.includes('CORRESPONDENTE')
	if (corretor && correspondente) return 'O corretor e o correspondente do caso'
	if (corretor) return 'O corretor do caso'
	if (correspondente) return 'O correspondente do caso'
	return null
}

/** O aviso verde depois do forçar, dizendo só quem foi avisado. */
export function avisoDoForcar(
	direcao: DirecaoDoForcar,
	entidade: EntidadeDoForcar,
	para: string,
	avisados: readonly AvisadoDoForcar[],
): string {
	const rotulo = rotuloDaEtapaForcada(entidade, para)
	const quem = quemEAvisado(avisados)
	const feito = `${direcao === 'AVANCAR' ? 'Avançado' : 'Voltado'} para ${rotulo}.`
	return quem ? `${feito} ${quem} ${avisados.length > 1 ? 'foram avisados' : 'foi avisado'}.` : feito
}
