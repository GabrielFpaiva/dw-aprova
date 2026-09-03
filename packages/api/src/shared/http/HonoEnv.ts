import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'

export interface HonoEnv {
	Variables: {
		usuario?: AuthenticatedUser
	}
}
