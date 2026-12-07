import { createHmac, timingSafeEqual } from 'node:crypto'

const PREFIXO = 'sha256='
const HEXA_DO_SHA256 = /^[0-9a-f]{64}$/i

/**
 * Confere o `X-Hub-Signature-256` da Meta: `sha256=` + o HMAC-SHA256 do corpo cru, com o App Secret de chave. Compara em
 * tempo constante, e só depois de conferir o formato: `timingSafeEqual` lança com tamanhos diferentes.
 */
export function assinaturaValida(corpo: Uint8Array, cabecalho: string | undefined, segredo: string): boolean {
	if (!segredo || !cabecalho?.startsWith(PREFIXO)) return false
	const recebida = cabecalho.slice(PREFIXO.length)
	if (!HEXA_DO_SHA256.test(recebida)) return false
	const esperada = createHmac('sha256', segredo).update(corpo).digest()
	return timingSafeEqual(esperada, Buffer.from(recebida, 'hex'))
}
