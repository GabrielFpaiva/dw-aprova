import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'

export interface HonoEnv {
	Variables: {
		usuario?: AuthenticatedUser
		/** Quem é o cliente anônimo desta chamada, quando veio o token da identificação. */
		clienteId?: string
		/** Posto só pelo middleware do token de rotinas: quem chama é o agendador, não uma pessoa. */
		sistema?: true
	}
}
