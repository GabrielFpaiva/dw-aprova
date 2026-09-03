import type { Papel } from './Papel'

export interface AuthenticatedUser {
	/** `sub` do JWT: id do usuário no Supabase Auth. */
	readonly id: string
	readonly email: string
	readonly papel: Papel
}
