import { BaseError } from '@shared/types/BaseError'
import { decodeJwt } from 'jose'
import type { StorageErrors } from './StorageErrors'

/**
 * Codifica cada segmento e preserva as barras: o caminho é hierárquico
 * (`negociacao/<id>/rg.pdf`), então barra é estrutura e não caractere de nome.
 */
export function encodePath(path: string): string {
	return path.split('/').map(encodeURIComponent).join('/')
}

export function tokenDaUrl(urlRelativa: string): string {
	const token = new URL(urlRelativa, 'http://storage.local').searchParams.get('token')
	if (!token) {
		throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { motivo: 'URL assinada sem token' })
	}

	return token
}

/**
 * Lê o prazo do próprio token devolvido, em vez de repetir aqui a conta que o servidor fez.
 *
 * `decodeJwt` não confere assinatura, e não precisa: o token acabou de ser emitido pelo
 * storage a nosso pedido, e o que se quer dele é a data para mostrar na tela, não uma
 * decisão de acesso. Quem valida é o próprio storage, na hora em que a URL for usada.
 */
export function expiracaoDoToken(token: string): Date {
	const { exp } = decodeJwt(token)
	if (!exp) {
		throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { motivo: 'token assinado sem exp' })
	}

	return new Date(exp * 1000)
}
