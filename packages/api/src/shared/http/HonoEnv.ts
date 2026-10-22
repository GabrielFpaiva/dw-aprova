import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import type { ContaDesativada } from '@shared/types/ExecutionContext'

export interface HonoEnv {
	Variables: {
		usuario?: AuthenticatedUser
		/** A sessão é válida e a conta do Hub existe, mas está desativada (task 106.9). Sem `usuario`. */
		contaDesativada?: ContaDesativada
		/** Quem é o cliente anônimo desta chamada, quando veio o token da identificação. */
		clienteId?: string
		/** Posto só pelo middleware do token de rotinas: quem chama é o agendador, não uma pessoa. */
		sistema?: true
	}
}
