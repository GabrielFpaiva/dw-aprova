import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DefinirMeuWhatsappInputSchema = z.object({
	whatsapp: TelefoneSchema,
})

export const DefinirMeuWhatsappOutputSchema = z.object({
	whatsapp: z.string(),
})

/**
 * O WhatsApp do perfil (task 92, reunião de 08/10): todo papel tem um, para o contato rápido entre a
 * equipe e com o cliente. Quem entrou depois da task informa no aceite do convite; quem já tinha conta,
 * aqui, sem obrigar.
 *
 * Como o `MeuPerfil`: sem `papeis` (todo papel interno chama por si) e "eu" vem só de `ctx.usuario.id`,
 * nunca da entrada — o Gerente não troca o número de outra pessoa.
 */
@injectable()
export class DefinirMeuWhatsapp extends Handler<
	typeof DefinirMeuWhatsappInputSchema,
	typeof DefinirMeuWhatsappOutputSchema
> {
	readonly name = 'definir_meu_whatsapp'
	readonly auditoria = 'registra'
	readonly inputSchema = DefinirMeuWhatsappInputSchema
	readonly outputSchema = DefinirMeuWhatsappOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const eu = await this.usuarioRepository.findByIdTravado(ctx.usuario!.id, transaction)
			if (!eu) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			eu.definirWhatsapp(input.whatsapp)
			await this.usuarioRepository.save(eu, transaction)

			// O número não entra: é dado pessoal, e a trilha só precisa dizer que mudou.
			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: eu.id.value,
				clienteId: null,
				dados: {},
			})

			return { whatsapp: eu.whatsapp as string }
		})
	}
}
