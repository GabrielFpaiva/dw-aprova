import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { type ContaErrors, ContasDeAcesso } from './ContasDeAcesso'
import type { Papel } from './Papel'

interface RespostaDeErro {
	error_code?: string
	msg?: string
	message?: string
}

/**
 * Cria a conta pela Admin API do Auth, com a service role.
 *
 * `email_confirm: true` porque quem chega aqui já provou o endereço: o token do convite foi
 * entregue naquele e-mail e voltou. Pedir uma segunda confirmação faria a pessoa clicar em
 * dois links para o mesmo fim, e o segundo poderia nunca chegar.
 *
 * `app_metadata: { papel }` porque `verifyToken` (`shared/auth/verifyToken.ts`) lê o papel do
 * token antes de qualquer consulta ao banco: sem ele no Auth, o primeiro login da conta recém
 * criada cai anônimo em toda rota protegida, mesmo com a linha certa já em `usuario`.
 */
@injectable()
export class SupabaseContasDeAcesso extends ContasDeAcesso {
	private readonly baseUrl: string
	private readonly serviceRoleKey: string

	constructor() {
		super()

		const url = process.env.SUPABASE_URL
		const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

		if (!url || !serviceRoleKey) {
			throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para criar contas de acesso')
		}

		this.baseUrl = `${url.replace(/\/+$/, '')}/auth/v1`
		this.serviceRoleKey = serviceRoleKey
	}

	async criar({ email, senha, papel }: { email: string; senha: string; papel: Papel }): Promise<string> {
		const resposta = await tryCatchAsync(() =>
			fetch(`${this.baseUrl}/admin/users`, {
				method: 'POST',
				headers: {
					apikey: this.serviceRoleKey,
					authorization: `Bearer ${this.serviceRoleKey}`,
					'content-type': 'application/json',
				},
				body: JSON.stringify({
					email,
					password: senha,
					email_confirm: true,
					app_metadata: { papel },
				}),
			}),
		)

		if (resposta.error || !resposta.data) {
			throw new BaseError<ContaErrors>('FALHA_NA_CONTA_DE_ACESSO', { causa: resposta.error })
		}

		if (!resposta.data.ok) {
			const corpo = (await resposta.data.json().catch(() => ({}))) as RespostaDeErro
			const texto = `${corpo.error_code ?? ''} ${corpo.msg ?? corpo.message ?? ''}`.toLowerCase()

			/**
			 * O GoTrue responde 422 com `email_exists` — em versões mais antigas, só a mensagem
			 * "already been registered". Os dois casos são a mesma resposta de negócio, e virar
			 * 500 aqui faria a tela culpar o servidor por um endereço que a pessoa digitou.
			 */
			if (texto.includes('email_exists') || texto.includes('already been registered')) {
				throw new BaseError<ContaErrors>('EMAIL_JA_CADASTRADO', { email })
			}

			throw new BaseError<ContaErrors>('FALHA_NA_CONTA_DE_ACESSO', {
				status: resposta.data.status,
				corpo,
			})
		}

		/**
		 * Guardado como o caminho de erro já era: 200 com corpo que não é JSON — proxy, gateway
		 * — lançaria `SyntaxError` cru, que vira 500 em vez do 502 mapeado. E lançaria **depois**
		 * de a conta existir no Auth, dentro da janela de conta órfã descrita em `AceitarConvite`.
		 */
		const criada = (await resposta.data.json().catch(() => ({}))) as { id?: string }
		if (!criada.id) {
			throw new BaseError<ContaErrors>('FALHA_NA_CONTA_DE_ACESSO', { motivo: 'conta criada sem id' })
		}

		return criada.id
	}
}
