import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose'
import type { AuthErrors } from './AuthErrors'
import type { AuthenticatedUser } from './AuthenticatedUser'
import { isPapel, Papel } from './Papel'

/**
 * Confere a assinatura da sessão e traduz o token em quem está chamando.
 *
 * Em produção a chave vem da JWKS do Supabase (`AUTH_JWKS_URL`), que roda as chaves sozinha.
 * Localmente basta o segredo simétrico (`AUTH_JWT_SECRET`), o mesmo que o `supabase start`
 * imprime — assim o caminho de login é exercitado em desenvolvimento, não só depois do deploy.
 *
 * O `papel` é aceito no topo do payload e em `app_metadata`, que é onde o Supabase guarda o
 * que o usuário não pode editar. `user_metadata` fica de fora de propósito: aquilo o próprio
 * dono da conta altera, e papel que o usuário escolhe não é autorização.
 */

/** `createRemoteJWKSet` traz cache e rotação de chave dentro dele; recriar a cada requisição jogaria isso fora. */
const jwksPorUrl = new Map<string, JWTVerifyGetKey>()

function chaveDeVerificacao(): JWTVerifyGetKey | Uint8Array {
	const jwksUrl = process.env.AUTH_JWKS_URL

	if (jwksUrl) {
		const cacheada = jwksPorUrl.get(jwksUrl)
		if (cacheada) return cacheada

		const jwks = createRemoteJWKSet(new URL(jwksUrl))
		jwksPorUrl.set(jwksUrl, jwks)
		return jwks
	}

	const segredo = process.env.AUTH_JWT_SECRET
	if (!segredo) {
		throw new Error('Defina AUTH_JWKS_URL ou AUTH_JWT_SECRET para verificar a sessão')
	}

	return new TextEncoder().encode(segredo)
}

function naoAutenticado(motivo: string): BaseError<AuthErrors> {
	return new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo })
}

function texto(valor: unknown): string | null {
	return typeof valor === 'string' && valor.length > 0 ? valor : null
}

function isRecord(valor: unknown): valor is Record<string, unknown> {
	return typeof valor === 'object' && valor !== null
}

export async function verifyToken(token: string): Promise<AuthenticatedUser> {
	// Fora do try: configuração faltando é falha de servidor, e virar 401 esconderia a causa.
	const chave = chaveDeVerificacao()

	const verificado = await tryCatchAsync(() => jwtVerify(token, chave))
	if (!verificado.data) throw naoAutenticado('assinatura inválida, expirado ou malformado')

	const { payload } = verificado.data

	/**
	 * Sem `sub` não há a quem atribuir a requisição. É também o que barra a chave `anon` do
	 * Supabase, que é um JWT assinado com o mesmo segredo do projeto e vai no front: ela
	 * passa na assinatura, mas não tem dono.
	 */
	const id = texto(payload.sub)
	if (!id) throw naoAutenticado('token sem sub')

	const email = texto(payload.email)
	if (!email) throw naoAutenticado('token sem email')

	const metadata = payload.app_metadata
	const bruto = payload.papel ?? (isRecord(metadata) ? metadata.papel : undefined)
	/**
	 * Tolerância da fase 2 (spec hub-sem-admin, "Migração de dados"): o token emitido antes da
	 * migration `0035` ainda diz `ADMIN_GERAL` até a sessão renovar. O papel que vale é o do banco
	 * (`Authentication.ts`); aqui só não pode ser recusado como desconhecido. Sai numa PR posterior.
	 * `ADMIN_IMOVEIS` não entra: a migration não deixa nenhum ativo.
	 */
	if (bruto === 'ADMIN_IMOVEIS') throw naoAutenticado('token sem papel conhecido')
	const papel = bruto === 'ADMIN_GERAL' ? Papel.DONO : bruto
	if (!isPapel(papel)) throw naoAutenticado('token sem papel conhecido')

	return { id, email, papel }
}
