import { db } from '@shared/db/drizzle'
import { sessaoDoApp } from '@shared/db/drizzle/schema'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { and, eq, isNull } from 'drizzle-orm'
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
 * **Preso à sessão do app** (`sid`, review do Codex na #269): a sessão revogada (o e-mail mudou, o refresh foi
 * reaproveitado) derruba também o token curto, sem esperar os 30 minutos. Por isso o middleware usa
 * `verificarClienteDaSessao`, que confere a sessão no banco a cada requisição.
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

export async function emitirTokenDeCliente(clienteId: string, sessaoId: string): Promise<TokenDeCliente> {
	const agora = Math.floor(Date.now() / 1000)
	const expiraEmSegundos = agora + ttlEmSegundos()

	const token = await new SignJWT({ sid: sessaoId })
		.setProtectedHeader({ alg: 'HS256' })
		.setSubject(clienteId)
		.setIssuer(EMISSOR)
		.setAudience(AUDIENCIA)
		.setIssuedAt(agora)
		.setExpirationTime(expiraEmSegundos)
		.sign(segredo())

	return { token, expiraEm: new Date(expiraEmSegundos * 1000) }
}

/** O token lido: de quem é e de qual sessão saiu. Só a assinatura e o prazo; a sessão viva é do chamador. */
export async function lerTokenDeCliente(token: string): Promise<{ clienteId: string; sessaoId: string }> {
	// Fora do try: segredo ausente é falha de servidor, e virar 401 esconderia a causa.
	const chave = segredo()

	const verificado = await tryCatchAsync(() =>
		jwtVerify(token, chave, { issuer: EMISSOR, audience: AUDIENCIA }),
	)
	if (!verificado.data) {
		throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'token de cliente inválido ou expirado' })
	}

	const { sub: clienteId, sid } = verificado.data.payload
	if (!clienteId) {
		throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'token de cliente sem sub' })
	}
	if (typeof sid !== 'string' || !sid) {
		throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'token de cliente sem sessão' })
	}

	return { clienteId, sessaoId: sid }
}

/** Devolve de quem é o token, ou `NAO_AUTENTICADO`. Nunca devolve papel: cliente não tem. Não olha a sessão. */
export async function verificarTokenDeCliente(token: string): Promise<string> {
	return (await lerTokenDeCliente(token)).clienteId
}

/**
 * O que o middleware usa: o token e a sessão de onde ele saiu, que tem de ser do mesmo cliente e não revogada. A
 * sessão substituída por uma renovação segue valendo para o token curto que já saiu dela, até ele vencer.
 */
export async function verificarClienteDaSessao(token: string): Promise<string> {
	const { clienteId, sessaoId } = await lerTokenDeCliente(token)
	const [viva] = await db
		.select({ id: sessaoDoApp.id })
		.from(sessaoDoApp)
		.where(
			and(eq(sessaoDoApp.id, sessaoId), eq(sessaoDoApp.clienteId, clienteId), isNull(sessaoDoApp.revogadaEm)),
		)
	if (!viva) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sessão do app revogada' })
	return clienteId
}
