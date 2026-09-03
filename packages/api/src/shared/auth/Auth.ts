// O import do db é relativo, e não pelo alias `@shared/*`: o CLI do Better Auth carrega
// este arquivo com jiti, que não conhece os paths do tsconfig e falha com MODULE_NOT_FOUND.
import { db } from '../db/drizzle'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin, twoFactor } from 'better-auth/plugins'
import { Papel } from './Papel'

/**
 * Autenticação dos perfis internos do Hub.
 *
 * O cliente do app entra por CPF e não passa por aqui: a conta dele só nasce no fim da
 * jornada de onboarding, e o identificador é outro. Quando esse caminho for implementado,
 * ele entra como um segundo método, não substitui este.
 */
export const auth = betterAuth({
	database: drizzleAdapter(db, { provider: 'pg' }),

	emailAndPassword: {
		enabled: true,
		/** O convite define a senha; ninguém se cadastra sozinho no Hub. */
		disableSignUp: true,
		minPasswordLength: 10,
	},

	user: {
		additionalFields: {
			/**
			 * `input: false` é o que impede alguém de escolher o próprio papel numa chamada
			 * de cadastro. Só a API, com a chave de serviço, escreve este campo.
			 */
			papel: {
				type: 'string',
				required: true,
				input: false,
				defaultValue: Papel.CORRETOR,
			},
			/** Código permanente do corretor, usado no link de atribuição direta. */
			codigoCorretor: {
				type: 'string',
				required: false,
				input: false,
			},
		},
	},

	session: {
		expiresIn: 60 * 60 * 8,
		updateAge: 60 * 60,
	},

	plugins: [
		/** TOTP: telas 02 e 04. */
		twoFactor({ issuer: 'DW Hub' }),
		/** Criar, listar, desativar e trocar papel — o que a tela A11 faz. */
		admin(),
	],
})

export type Auth = typeof auth
