import type { Papel } from './Papel'

export interface AuthenticatedUser {
	/** `sub` do JWT: id do usuário no Supabase Auth. */
	readonly id: string
	readonly email: string
	readonly papel: Papel
	/**
	 * Nível da sessão no Supabase (`aal` do JWT): `aal2` quando o segundo fator foi conferido. Ausente ou
	 * qualquer outro valor fica `undefined`, que o middleware trata como sem segundo fator (task 101-F).
	 */
	readonly aal?: 'aal1' | 'aal2'
	/** O papel do banco, só quando a requisição age em outro (o modo corretor da gerente, `papelEfetivo`). */
	readonly papelReal?: Papel
}
