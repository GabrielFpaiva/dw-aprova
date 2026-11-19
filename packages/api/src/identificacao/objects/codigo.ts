import { createHmac, randomInt } from 'node:crypto'
import { z } from 'zod'

export const VALIDADE_DO_CODIGO_MS = 10 * 60_000
export const TENTATIVAS_POR_DESAFIO = 5
export const ENVIOS_POR_CPF_POR_HORA = 3

/** String, nunca número: o zero à esquerda do código colado do e-mail sumiria. */
export const CodigoSchema = z
	.string()
	.trim()
	.regex(/^\d{6}$/)

/** `randomInt` do `crypto`, não `Math.random`: o código é credencial. */
export function gerarCodigo(): string {
	return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

/**
 * O pepper do servidor: o código tem 10^6 valores e o CPF 10^9, então um sha256 puro de qualquer um dos dois cai
 * em força bruta (ou tabela pronta) com o banco vazado. Com a chave só no servidor, o vazamento do banco não basta.
 * Falha fechado, como `CLIENTE_TOKEN_SECRET`: sem a variável não há hash, e o erro diz qual falta.
 */
function pepper(): string {
	const valor = process.env.IDENTIFICACAO_PEPPER
	if (!valor) throw new Error('Defina IDENTIFICACAO_PEPPER para gravar o código e o CPF da identificação')
	return valor
}

/**
 * HMAC-SHA256 em hex (64 caracteres) do código, do CPF e do refresh token. O refresh (256 bits aleatórios) não
 * precisaria do pepper, mas passa pela mesma função para haver um caminho de hash só; o custo é que trocar o pepper
 * derruba as sessões abertas, o mesmo efeito que trocar o `CLIENTE_TOKEN_SECRET` tem nos tokens curtos.
 */
export function hashDe(valor: string): string {
	return createHmac('sha256', pepper()).update(valor).digest('hex')
}

/**
 * O código fixo da revisão da loja (Apple): o revisor não lê o e-mail do CPF de teste. Vale **só** para o CPF de
 * `REVISAO_CPF`, com `REVISAO_CODIGO` de 6 dígitos; sem as duas variáveis, ou com valor torto, não há exceção.
 * É uma exceção de autenticação: ligue no Render para a revisão e **apague as duas variáveis depois da aprovação**.
 */
export function codigoDeRevisao(cpfHash: string): string | null {
	const cpf = process.env.REVISAO_CPF
	const codigo = process.env.REVISAO_CODIGO
	if (!cpf || !codigo || !/^\d{6}$/.test(codigo)) return null
	return hashDe(cpf) === cpfHash ? codigo : null
}

/** "m***@gmail.com": a primeira letra e o domínio, para a pessoa reconhecer o próprio e-mail e mais ninguém. */
export function mascararEmail(email: string): string {
	const [local, dominio] = email.split('@')
	return `${(local ?? '').slice(0, 1)}***@${dominio ?? ''}`
}
