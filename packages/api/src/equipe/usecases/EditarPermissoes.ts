import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_INTERNOS, Papel, type PapelInterno } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { garantirQueNaoEOUltimoAdmin } from './DesativarUsuario'

export const EditarPermissoesInputSchema = z.object({
	id: z.uuid(),
	papel: z.enum(PAPEIS_INTERNOS),
})

export const EditarPermissoesOutputSchema = z.object({
	id: z.string(),
	papel: z.enum(PAPEIS_INTERNOS),
})

/**
 * Troca o papel de alguém da equipe.
 *
 * O código do corretor não acompanha a troca — não é emitido para quem virou corretor agora,
 * nem retirado de quem deixou de ser. Ele identifica um link que já circula, não um cargo.
 */
@injectable()
export class EditarPermissoes extends Handler<
	typeof EditarPermissoesInputSchema,
	typeof EditarPermissoesOutputSchema
> {
	readonly name = 'editar_permissoes'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = EditarPermissoesInputSchema
	readonly outputSchema = EditarPermissoesOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const alvo = await this.usuarioRepository.findById(input.id, transaction)
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			/** Rebaixar o último administrador deixa a equipe sem administração, igual a desativá-lo. */
			if (input.papel !== Papel.ADMIN_GERAL) {
				await garantirQueNaoEOUltimoAdmin(this.usuarioRepository, alvo, transaction)
			}

			const de = alvo.papel
			alvo.trocarPapel(input.papel)
			await this.usuarioRepository.save(alvo, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: alvo.id.value,
				clienteId: null,
				dados: { de, para: alvo.papel },
			})

			return { id: alvo.id.value, papel: alvo.papel as PapelInterno }
		})
	}
}
