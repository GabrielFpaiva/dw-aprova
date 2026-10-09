import type { TomSelo } from '@/components/hub/Selo'
import { ErroDaApi } from './api'
import { valorDigitado } from './cadastroDoEstoque'
import { textoGeralDaAcao } from './falhas'
import { data, dataDigitada, dinheiro, PRIMEIRO_ANO_DIGITAVEL } from './formatar'

/**
 * O pós-conformidade de uma negociação (task 68 na API, telas da task 69): prefeitura, nota,
 * pagamento e encerramento, em ordem. Espelha `EtapaFinanceiro` e `FormaDePagamento` da API.
 */
export const ETAPAS_DO_FINANCEIRO = [
	'AGUARDANDO_PREFEITURA',
	'PREFEITURA_PAGOU',
	'NOTA_EMITIDA',
	'PAGAMENTO_EFETUADO',
	'ENCERRADO',
] as const
export type EtapaDoFinanceiro = (typeof ETAPAS_DO_FINANCEIRO)[number]

export const FORMAS_DE_PAGAMENTO = ['PIX', 'TRANSFERENCIA', 'BOLETO', 'CHEQUE'] as const
export type FormaDePagamento = (typeof FORMAS_DE_PAGAMENTO)[number]

/** O que `GET /negociacoes/:id/financeiro` devolve, e o campo `financeiro` das leituras do Hub. */
export interface FinanceiroLido {
	id: string
	negociacaoId: string
	/** A API de antes da task 69 não manda. */
	processoId?: string
	/** `string`, e não a lista: a API à frente do site pode trazer uma etapa que a tela não conhece. */
	etapa: string
	prefeituraPagouEm: string | null
	nota: { numero: string; emitidaEm: string; valor: string } | null
	pagamento: { pagoEm: string; valor: string; forma: string } | null
	abertoEm: Date
	atualizadoEm: Date
	encerradoEm: Date | null
}

/** Cada etapa como selo. A que espera alguém de fora (a prefeitura) é a de aviso. */
export const ETAPA_DO_FINANCEIRO: Record<EtapaDoFinanceiro, { rotulo: string; tom: TomSelo }> = {
	AGUARDANDO_PREFEITURA: { rotulo: 'Aguardando a prefeitura', tom: 'warn' },
	PREFEITURA_PAGOU: { rotulo: 'Prefeitura pagou', tom: 'info' },
	NOTA_EMITIDA: { rotulo: 'Nota emitida', tom: 'info' },
	PAGAMENTO_EFETUADO: { rotulo: 'Pagamento efetuado', tom: 'info' },
	ENCERRADO: { rotulo: 'Encerrado', tom: 'green' },
}

const ehEtapa = (etapa: string): etapa is EtapaDoFinanceiro => Object.hasOwn(ETAPA_DO_FINANCEIRO, etapa)

/**
 * O selo de uma etapa, com um neutro para a que a tela não conhece: com a API à frente do site, o
 * lookup direto seria `undefined.tom`, e a tela cairia inteira (revisar-pr, #185).
 */
export function etapaDoFinanceiro(etapa: string): { rotulo: string; tom: TomSelo } {
	return ehEtapa(etapa) ? ETAPA_DO_FINANCEIRO[etapa] : { rotulo: 'Etapa não reconhecida', tom: 'neutro' }
}

/** A forma do pagamento, como a lista do diálogo e a linha do painel a escrevem. */
export const FORMA_DE_PAGAMENTO: Record<FormaDePagamento, string> = {
	PIX: 'Pix',
	TRANSFERENCIA: 'Transferência',
	BOLETO: 'Boleto',
	CHEQUE: 'Cheque',
}

export function formaDePagamento(forma: string): string {
	return Object.hasOwn(FORMA_DE_PAGAMENTO, forma) ? FORMA_DE_PAGAMENTO[forma as FormaDePagamento] : forma
}

/** O registro que cada etapa pede para andar, pela rota do módulo (`POST /negociacoes/:id/financeiro/<rota>`). */
export type PassoDoFinanceiro = 'prefeitura' | 'nota' | 'pagamento' | 'encerramento'

const PROXIMO: Record<EtapaDoFinanceiro, PassoDoFinanceiro | null> = {
	AGUARDANDO_PREFEITURA: 'prefeitura',
	PREFEITURA_PAGOU: 'nota',
	NOTA_EMITIDA: 'pagamento',
	PAGAMENTO_EFETUADO: 'encerramento',
	ENCERRADO: null,
}

/** O que falta registrar; null no encerrado e na etapa que a tela não conhece (não oferece o que não sabe). */
export function proximoPasso(etapa: string): PassoDoFinanceiro | null {
	return ehEtapa(etapa) ? PROXIMO[etapa] : null
}

/** O botão de cada passo, e o título do diálogo dele. */
export const ACAO_DO_PASSO: Record<PassoDoFinanceiro, string> = {
	prefeitura: 'Registrar pagamento da prefeitura',
	nota: 'Registrar nota emitida',
	pagamento: 'Registrar pagamento',
	encerramento: 'Encerrar financeiro',
}

/** "2026-09-20" (a data de negócio da API) como "20/09/2026". */
export function dataDeNegocio(aaaaMmDd: string): string {
	const [ano, mes, dia] = aaaaMmDd.split('-')
	return ano && mes && dia ? `${dia}/${mes}/${ano}` : aaaaMmDd
}

/**
 * As linhas do painel "Financeiro" (B08, A06, C02): uma por etapa, na ordem, com o que ela registrou
 * ou "—" enquanto não chegou. O número da nota vem inteiro: quem lê é da equipe, e a nota é da DW.
 */
export function linhasDoFinanceiro(f: FinanceiroLido): { rotulo: string; valor: string; tom?: 'apagado' }[] {
	const linhas = [
		{ rotulo: 'Etapa', valor: etapaDoFinanceiro(f.etapa).rotulo },
		{ rotulo: 'Aberto em', valor: data(f.abertoEm) },
		{
			rotulo: 'Prefeitura pagou em',
			valor: f.prefeituraPagouEm ? dataDeNegocio(f.prefeituraPagouEm) : '—',
		},
		{
			rotulo: 'Nota',
			valor: f.nota
				? `${f.nota.numero} · ${dataDeNegocio(f.nota.emitidaEm)} · ${dinheiro(f.nota.valor)}`
				: '—',
		},
		{
			rotulo: 'Pagamento',
			valor: f.pagamento
				? `${dinheiro(f.pagamento.valor)} · ${formaDePagamento(f.pagamento.forma)} · ${dataDeNegocio(f.pagamento.pagoEm)}`
				: '—',
		},
		{ rotulo: 'Encerrado em', valor: f.encerradoEm ? data(f.encerradoEm) : '—' },
	]
	// o que ainda não chegou fica apagado, como o que falta nos outros painéis
	return linhas.map(l => (l.valor === '—' ? { ...l, tom: 'apagado' as const } : l))
}

/** O `max(60)` do número da nota (`NUMERO_DA_NOTA` da entidade e o `varchar(60)` da coluna), depois do trim. */
export const NUMERO_DA_NOTA_MAXIMO = 60

/** O que o diálogo tem digitado. As datas em "dd/mm/aaaa"; o valor como a `mascararDinheiro` escreve. */
export interface RegistroDigitado {
	data: string
	numero: string
	valor: string
	forma: FormaDePagamento | ''
}

export type CampoDoRegistro = keyof RegistroDigitado

export type PedidoDoRegistro = { corpo: Record<string, string> } | { erro: string; campo: CampoDoRegistro }

export function registroVazio(agora = new Date()): RegistroDigitado {
	return { data: data(agora), numero: '', valor: '', forma: '' }
}

/**
 * A data digitada como a API a quer (`aaaa-mm-dd`), com as recusas da entidade (`dataPassada`): o dia
 * existe, não é antes de 2000 e não passou de hoje no fuso do negócio. "Hoje" é o de Fortaleza, o
 * mesmo -03:00 de João Pessoa que a API usa.
 */
function dataParaApi(texto: string, agora: Date): { valor: string } | { erro: string } {
	const ano = Number(/\/(\d{4})$/.exec(texto.trim())?.[1])
	if (ano < PRIMEIRO_ANO_DIGITAVEL)
		return { erro: `Confira o ano: o financeiro não registra data antes de ${PRIMEIRO_ANO_DIGITAVEL}.` }
	const dia = dataDigitada(texto)
	if (!dia) return { erro: 'Data inválida. Use dd/mm/aaaa.' }
	const hoje = dataDigitada(data(agora)) as Date
	if (dia.getTime() > hoje.getTime()) return { erro: 'A data não pode ser depois de hoje.' }
	return { valor: dia.toISOString().slice(0, 10) }
}

/**
 * O valor em reais para a API ("4.500,50" → "4500.50"), com o limite da coluna (`numeric(12, 2)`,
 * dez dígitos inteiros) e sem zero, como a entidade recusa (`dinheiro`).
 */
function valorParaApi(texto: string): { valor: string } | { erro: string } {
	const decimal = valorDigitado(texto)
	if (!decimal || Number(decimal) <= 0) return { erro: 'Use reais com até dois centavos: 4.500 ou 4.500,50.' }
	return { valor: decimal }
}

/**
 * O corpo do passo, validado antes da API com as regras dela: a tela não manda o que já se sabe que
 * vai voltar como `FINANCEIRO_INVALIDO` (revisar-pr, "front mais frouxo que a API").
 */
export function corpoDoRegistro(
	passo: PassoDoFinanceiro,
	digitado: RegistroDigitado,
	agora = new Date(),
): PedidoDoRegistro {
	if (passo === 'encerramento') return { corpo: {} }
	const dia = dataParaApi(digitado.data, agora)
	if ('erro' in dia) return { erro: dia.erro, campo: 'data' }
	if (passo === 'prefeitura') return { corpo: { pagoEm: dia.valor } }
	if (passo === 'nota') {
		const numero = digitado.numero.trim()
		if (!numero) return { erro: 'Escreva o número da nota.', campo: 'numero' }
		if ([...numero].length > NUMERO_DA_NOTA_MAXIMO)
			return { erro: `O número tem no máximo ${NUMERO_DA_NOTA_MAXIMO} caracteres.`, campo: 'numero' }
		const valor = valorParaApi(digitado.valor)
		if ('erro' in valor) return { erro: valor.erro, campo: 'valor' }
		return { corpo: { numero, emitidaEm: dia.valor, valor: valor.valor } }
	}
	const valor = valorParaApi(digitado.valor)
	if ('erro' in valor) return { erro: valor.erro, campo: 'valor' }
	if (!digitado.forma) return { erro: 'Escolha como o pagamento chegou.', campo: 'forma' }
	return { corpo: { pagoEm: dia.valor, valor: valor.valor, forma: digitado.forma } }
}

const MUDOU =
	'O financeiro desta venda mudou enquanto isso. A tela já foi atualizada: confira antes de registrar de novo.'

const MENSAGEM: Record<string, string> = {
	TRANSICAO_DE_FINANCEIRO_INVALIDA: MUDOU,
	NEGOCIACAO_ENCERRADA: 'A negociação desta venda foi cancelada: o financeiro dela não anda mais.',
	FINANCEIRO_NAO_ENCONTRADO: 'Este financeiro não está mais ao seu alcance. A tela já foi atualizada.',
	FINANCEIRO_INVALIDO:
		'Confira a data e o valor: a data não pode ser futura, e o valor tem de ser maior que zero.',
	ENTRADA_INVALIDA: 'Confira os campos e tente de novo.',
}

/** O texto de um erro do registro; o que não tem texto próprio fica com o genérico. */
export function mensagemDoErroDoFinanceiro(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	const generica = 'Não foi possível registrar agora. Tente de novo em instantes.'
	return erro instanceof ErroDaApi && erro.codigo ? (MENSAGEM[erro.codigo] ?? generica) : generica
}

/**
 * Os erros que nenhuma nova tentativa no mesmo diálogo resolve: a etapa já andou (outra aba, outra
 * pessoa), a negociação foi cancelada, ou o registro saiu do alcance. O diálogo fecha e o erro fica
 * sobre a tela relida (revisar-pr, "diálogo que sobrevive à ação que o abriu").
 */
const ENCERRA_O_REGISTRO = new Set([
	'TRANSICAO_DE_FINANCEIRO_INVALIDA',
	'NEGOCIACAO_ENCERRADA',
	'FINANCEIRO_NAO_ENCONTRADO',
])

export function encerraORegistro(erro: unknown): boolean {
	return erro instanceof ErroDaApi && !!erro.codigo && ENCERRA_O_REGISTRO.has(erro.codigo)
}

/** O aviso de sucesso de cada passo. */
export const REGISTRADO: Record<PassoDoFinanceiro, string> = {
	prefeitura: 'Pagamento da prefeitura registrado.',
	nota: 'Nota emitida registrada.',
	pagamento: 'Pagamento registrado.',
	encerramento: 'Financeiro encerrado.',
}

/**
 * O diálogo aberto cuja etapa a releitura viva tirou da tela: outra pessoa (ou outra aba) registrou
 * antes. Sai sobre a tela, como o erro terminal (`erroForaDoDialogo`).
 */
export const REGISTRADA_POR_OUTRO = 'Outra pessoa registrou esta etapa.'
