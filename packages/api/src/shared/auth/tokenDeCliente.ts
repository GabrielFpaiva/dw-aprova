import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { jwtVerify, SignJWT } from 'jose'
import type { AuthErrors } from './AuthErrors'

/**
 * O token que o app do cliente carrega entre a identificação e o resto da jornada.
 *
 * Existe porque o CPF — dado praticamente público no Brasil — não prova quem é a pessoa: sem token, qualquer um
 * com o CPF de outra leria a jornada dela. Quem emite é o `VerificarCodigo`, e só depois do código certo enviado ao
 * e-mail do cadastro (task 29); o `RenovarSessao` emite outro com o refresh token. O token prova que a pessoa passou
 * por essa porta, e vale por pouco tempo.
 *
 * Não é sessão: não tem papel, não vale para nenhuma rota do Hub, e o `aud` fecha a troca
 * nos dois sentidos — sessão do Supabase não abre a jornada, token de cliente não abre o
 * Hub. Sessão de verdade nasce quando existir conta, que é outra task.
 */

const AUDIENCIA = 'cliente'
const EMISSOR = 'dw-aprova/api'
const TTL_PADRAO_SEGUNDOS = 30 * 60

export interface TokenDeCliente {
	token: string
	expiraEm: Date
}

/**
 * Segredo próprio, e não o `AUTH_JWT_SECRET` do Supabase, de propósito: aquele também
 * assina a chave `anon`, que vai no front. Emitir com ele juntaria numa chave só a
 * autoridade de duas coisas com públicos diferentes.
 */
function segredo(): Uint8Array {
	const valor = process.env.CLIENTE_TOKEN_SECRET
	if (!valor) {
		throw new Error('Defina CLIENTE_TOKEN_SECRET para emitir o token do app do cliente')
	}

	return new TextEncoder().encode(valor)
}

function ttlEmSegundos(): number {
	const bruto = Number(process.env.CLIENTE_TOKEN_TTL_SEGUNDOS)
	return Number.isFinite(bruto) && bruto > 0 ? Math.floor(bruto) : TTL_PADRAO_SEGUNDOS
}

export async function emitirTokenDeCliente(clienteId: string): Promise<TokenDeCliente> {
	const agora = Math.floor(Date.now() / 1000)
	const expiraEmSegundos = agora + ttlEmSegundos()

	const token = await new SignJWT({})
		.setProtectedHeader({ alg: 'HS256' })
		.setSubject(clienteId)
		.setIssuer(EMISSOR)
		.setAudience(AUDIENCIA)
		.setIssuedAt(agora)
		.setExpirationTime(expiraEmSegundos)
		.sign(segredo())

	return { token, expiraEm: new Date(expiraEmSegundos * 1000) }
}

/** Devolve de quem é o token, ou `NAO_AUTENTICADO`. Nunca devolve papel: cliente não tem. */
export async function verificarTokenDeCliente(token: string): Promise<string> {
	// Fora do try: segredo ausente é falha de servidor, e virar 401 esconderia a causa.
	const chave = segredo()

	const verificado = await tryCatchAsync(() =>
		jwtVerify(token, chave, { issuer: EMISSOR, audience: AUDIENCIA }),
	)
	if (!verificado.data) {
		throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'token de cliente inválido ou expirado' })
	}

	const clienteId = verificado.data.payload.sub
	if (!clienteId) {
		throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'token de cliente sem sub' })
	}

	return clienteId
}
