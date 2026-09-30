import type { TomSelo } from '@/components/hub/Selo'
import { ErroDaApi } from './api'
import { mensagemDaAcao } from './falhas'
import { diaMes } from './formatar'

/**
 * A análise de crédito como etapa do processo (task 65, decisão 7 da supertask de 29/09): entre os
 * documentos e a simulação, registrada pelo Gerente ou pelo correspondente. Aprovado segue para a
 * simulação; recusado e condicionado encerram o processo.
 *
 * O tamanho da condição é o da entidade `ProcessoCaixa` da API (`CONDICAO_DO_CREDITO`), e um teste lê
 * o arquivo dela: a tela que aceitasse mais mandaria o que já se sabe que vai falhar.
 */
export const CONDICAO_DO_CREDITO = { minimo: 2, maximo: 500 } as const

/** O `ResultadoAnaliseCredito` da API. `APROVADO_30`/`_25`: o percentual do imóvel que o banco financia. */
export type ResultadoDoCredito = 'APROVADO_30' | 'APROVADO_25' | 'RECUSADO' | 'CONDICIONADO'

/** O que as leituras da C02 e da B08/A06 trazem em `credito` (`CreditoLidoSchema`, na API). */
export interface CreditoLido {
	resultado: ResultadoDoCredito
	condicao: string | null
	em: Date
	/** O nome de quem registrou. */
	por: string
}

export const RESULTADO_DO_CREDITO: Record<ResultadoDoCredito, { rotulo: string; tom: TomSelo }> = {
	APROVADO_30: { rotulo: 'Aprovado · 30% do imóvel', tom: 'green' },
	APROVADO_25: { rotulo: 'Aprovado · 25% do imóvel', tom: 'green' },
	RECUSADO: { rotulo: 'Recusado', tom: 'danger' },
	CONDICIONADO: { rotulo: 'Condicionado', tom: 'warn' },
}

/** As opções do campo do diálogo, na ordem da ata. */
export const OPCOES_DO_CREDITO = (Object.keys(RESULTADO_DO_CREDITO) as ResultadoDoCredito[]).map(valor => ({
	valor,
	rotulo: RESULTADO_DO_CREDITO[valor].rotulo,
}))

export const aprova = (resultado: ResultadoDoCredito) =>
	resultado === 'APROVADO_30' || resultado === 'APROVADO_25'

/** Em pontos de código, como a API conta (o `[...texto].length` da entidade e o `char_length` do banco). */
export const caracteresDaCondicao = (texto: string): number => [...texto.trim()].length

/**
 * Confere antes de chamar a API. A condição só existe no condicionado, aparada; nos outros resultados
 * ela não vai, nem se o campo tiver sobrado preenchido de uma escolha anterior.
 */
export function conferirAnaliseDeCredito(
	resultado: ResultadoDoCredito | '',
	condicao: string,
): { corpo: { resultado: ResultadoDoCredito; condicao?: string } } | { erro: string } {
	if (!resultado) return { erro: 'Escolha o resultado da análise.' }
	if (resultado !== 'CONDICIONADO') return { corpo: { resultado } }
	const tamanho = caracteresDaCondicao(condicao)
	if (tamanho < CONDICAO_DO_CREDITO.minimo) return { erro: 'Escreva a condição do crédito.' }
	if (tamanho > CONDICAO_DO_CREDITO.maximo)
		return { erro: `Use até ${CONDICAO_DO_CREDITO.maximo} caracteres (tem ${tamanho}).` }
	return { corpo: { resultado, condicao: condicao.trim() } }
}

/**
 * O resultado numa linha: o detalhe da etapa na C02 e o valor no painel do financiamento da B08.
 * "Aprovado · 30% do imóvel · 28/09 · Rodrigo Caldas"; o condicionado leva a condição.
 */
export function resumoDoCredito(c: CreditoLido, comQuem = true): string {
	return [
		RESULTADO_DO_CREDITO[c.resultado]?.rotulo ?? c.resultado,
		c.condicao,
		comQuem ? diaMes(c.em) : null,
		comQuem ? c.por : null,
	]
		.filter(Boolean)
		.join(' · ')
}

/**
 * O detalhe do card "Próximo passo" da B16 com o crédito não aprovado (review da #185): o resultado, a
 * condição e a saída, que é pela negociação. "Condicionado: Entrada de R$ 20 mil. Sinalize…"
 *
 * A saída abre pela sinalização, e não pela troca de unidade: o `TrocarUnidade` mantém a negociação,
 * então o card continua aqui depois da troca, e mandar trocar quem acabou de trocar confunde. "Com a
 * unidade que estiver na negociação" serve a quem trocou e a quem não trocou.
 */
export function detalheDoCreditoNaoAprovado(resultado: string | null, condicao: string | null): string {
	const rotulo = resultado
		? (RESULTADO_DO_CREDITO[resultado as ResultadoDoCredito]?.rotulo ?? resultado)
		: null
	const desfecho = [rotulo, condicao?.trim().replace(/\.+$/, '')].filter(Boolean).join(': ')
	const saida =
		'Sinalize a documentação para um processo novo quando o cliente quiser seguir, com a unidade que estiver na negociação. Se ele desistir, cancele a negociação.'
	return desfecho ? `${desfecho}. ${saida}` : saida
}

/** Os erros que nenhuma nova tentativa resolve: a análise já foi registrada, ou o processo acabou. */
export const TERMINAIS_DA_ANALISE = new Set([
	'TRANSICAO_DE_PROCESSO_INVALIDA',
	'NEGOCIACAO_ENCERRADA',
	'PROCESSO_NAO_ENCONTRADO',
])

const MENSAGEM: Record<string, string> = {
	TRANSICAO_DE_PROCESSO_INVALIDA:
		'A análise de crédito deste processo já foi registrada, ou ele já andou. A tela foi atualizada.',
	NEGOCIACAO_ENCERRADA: 'A negociação foi encerrada, e o processo não recebe mais a análise.',
	PROCESSO_NAO_ENCONTRADO: 'Este processo não está mais com você.',
	ANALISE_DE_CREDITO_INVALIDA: 'Confira o resultado: o condicionado pede a condição, e os outros não levam.',
}

/**
 * O Gerente alcança qualquer processo: para ele o 404 não é "saiu das suas mãos", é o processo que não
 * existe mais (review da #185).
 */
const MENSAGEM_DO_GERENTE: Record<string, string> = {
	PROCESSO_NAO_ENCONTRADO: 'Este processo não foi encontrado. A tela foi atualizada.',
}

export function mensagemDoErroDaAnalise(erro: unknown, doGerente = false): string {
	return mensagemDaAcao(erro, e => {
		const codigo = e instanceof ErroDaApi ? e.codigo : undefined
		return (
			(codigo && doGerente ? MENSAGEM_DO_GERENTE[codigo] : undefined) ??
			(codigo ? MENSAGEM[codigo] : undefined) ??
			'Não foi possível registrar a análise. Tente de novo.'
		)
	})
}

/** O aviso verde depois de registrar. */
export function avisoDaAnalise(resultado: ResultadoDoCredito): string {
	return aprova(resultado)
		? 'Crédito aprovado. O processo segue para a simulação.'
		: 'Análise registrada. O processo foi encerrado, e o corretor foi avisado.'
}
