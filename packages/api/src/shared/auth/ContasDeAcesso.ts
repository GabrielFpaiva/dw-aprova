import type { Papel } from './Papel'

export type ContaErrors = 'EMAIL_JA_CADASTRADO' | 'FALHA_NA_CONTA_DE_ACESSO'

/**
 * A porta por onde nasce uma conta de acesso.
 *
 * A identidade mora no Supabase Auth — e-mail, senha, segundo fator e sessão são dele — e
 * `usuario.id` referencia `auth.users(id)`. Convidar alguém, então, não é só inserir uma
 * linha: a conta do outro lado precisa existir antes, e é isto que a cria.
 *
 * **O 2FA não passa por aqui.** O enroll de MFA do Supabase é feito pelo cliente, com a
 * sessão da própria pessoa; a API nunca vê o segredo TOTP e não teria onde guardá-lo. A tela
 * de convite cria a senha por `AceitarConvite` e faz o enroll depois, já autenticada.
 *
 * Fica em `shared/auth` e não em `equipe` porque é infraestrutura de identidade, não regra de
 * equipe — o mesmo motivo que põe `buscarPerfilNoBanco` aqui.
 */
export abstract class ContasDeAcesso {
	/**
	 * Devolve o id da conta criada, que vira o `id` do `Usuario`.
	 *
	 * `papel` grava em `app_metadata` no Auth — é o que `verifyToken` (`shared/auth/
	 * verifyToken.ts`) lê do token antes mesmo de a requisição chegar ao banco. Sem ele, toda
	 * conta nascida daqui teria token sem papel conhecido e cairia anônima em qualquer rota
	 * protegida, mesmo com a linha certa em `usuario`.
	 */
	abstract criar(input: { email: string; senha: string; papel: Papel }): Promise<string>
}
