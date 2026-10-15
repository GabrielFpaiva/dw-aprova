import { createHash, randomInt } from 'node:crypto'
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

export function hashDe(valor: string): string {
	return createHash('sha256').update(valor).digest('hex')
}

/** "m***@gmail.com": a primeira letra e o domínio, para a pessoa reconhecer o próprio e-mail e mais ninguém. */
export function mascararEmail(email: string): string {
	const [local, dominio] = email.split('@')
	return `${(local ?? '').slice(0, 1)}***@${dominio ?? ''}`
}
