/**
 * Dinheiro e percentual como texto decimal, de ponta a ponta (task 70). O Postgres guarda
 * `numeric(12, 2)` e `numeric(5, 2)` e os devolve como texto com duas casas; aqui se valida no mesmo
 * formato e se calcula em centavos inteiros (`bigint`), sem ponto flutuante.
 *
 * O `Financeiro` (task 68) tem a própria validação de valor, igual a esta; pode passar a usar esta
 * quando alguém mexer nele.
 */

/** Dez dígitos inteiros: o maior valor que `numeric(12, 2)` guarda. */
const DINHEIRO = /^\d{1,10}(\.\d{1,2})?$/
/** Até 100,00: o maior percentual que `numeric(5, 2)` precisa guardar. */
const PERCENTUAL = /^\d{1,3}(\.\d{1,2})?$/

function comDuasCasas(valor: string): string {
	const [inteiro = '0', decimais = ''] = valor.split('.')
	return `${BigInt(inteiro)}.${decimais.padEnd(2, '0')}`
}

/**
 * Sem literal `0n`: o site importa este arquivo no teste que compara a regra do percentual, e o
 * `tsconfig` dele mira abaixo do ES2020.
 */
const ZERO = BigInt(0)
const CEM_POR_CENTO = BigInt(10000)
const MEIO_CENTAVO = BigInt(5000)

/** Em centavos (ou centésimos de ponto percentual), a partir do texto já normalizado. */
const centesimos = (normalizado: string): bigint => BigInt(normalizado.replace('.', ''))

function deCentesimos(valor: bigint): string {
	const texto = valor.toString().padStart(3, '0')
	return `${texto.slice(0, -2)}.${texto.slice(-2)}`
}

/** Reais positivos com até duas casas, devolvidos com duas (`"4500"` → `"4500.00"`); fora disso, `null`. */
export function dinheiroNormalizado(valor: string): string | null {
	if (!DINHEIRO.test(valor)) return null
	const normalizado = comDuasCasas(valor)
	return centesimos(normalizado) > ZERO ? normalizado : null
}

/** Percentual de 0,01 a 100 com até duas casas, devolvido com duas (`"5"` → `"5.00"`); fora disso, `null`. */
export function percentualNormalizado(valor: string): string | null {
	if (!PERCENTUAL.test(valor)) return null
	const normalizado = comDuasCasas(valor)
	const n = centesimos(normalizado)
	return n > ZERO && n <= CEM_POR_CENTO ? normalizado : null
}

/**
 * VGV × percentual, arredondado ao centavo com o meio centavo para cima (o `round` do Postgres para
 * `numeric`, nos positivos). Recebe os dois já normalizados. É o único lugar que faz a conta: a
 * negociação grava o resultado, e quem lê (tela, painel de metas) lê o gravado.
 */
export function comissaoDe(vgv: string, percentual: string): string {
	// centavos × centésimos de ponto ÷ 100 (centésimos → ponto) ÷ 100 (ponto → fração)
	const produto = centesimos(vgv) * centesimos(percentual)
	return deCentesimos((produto + MEIO_CENTAVO) / CEM_POR_CENTO)
}
