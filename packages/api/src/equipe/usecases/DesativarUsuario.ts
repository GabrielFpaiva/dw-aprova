import type { Usuario } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BooleanoSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DesativarUsuarioInputSchema = z.object({
	id: z.uuid(),
	/** Um endpoint só para os dois sentidos: a tela A11 tem um interruptor, não dois botões. */
	ativo: BooleanoSchema,
})

export const DesativarUsuarioOutputSchema = z.object({
	id: z.string(),
	ativo: z.boolean(),
})

/**
 * Recusa deixar a equipe sem quem a administre.
 *
 * A contagem trava as linhas antes de contar. Sem o lock, dois administradores saindo ao
 * mesmo tempo leem "somos dois", os dois passam, e o sistema fica sem nenhum — ninguém para
 * convidar, trocar papel ou redistribuir, e sem caminho de volta pela própria API.
 *
 * Mora aqui, e é chamada também por `EditarPermissoes`, porque rebaixar o último
 * administrador produz exatamente o mesmo estado que desativá-lo. Duas cópias desta regra é
 * como uma delas acaba mais permissiva que a outra.
 */
export async function garantirQueNaoEOUltimoAdmin(
	usuarios: UsuarioRepository,
	alvo: Usuario,
	transaction: Transaction,
): Promise<void> {
	if (alvo.papel !== Papel.ADMIN_GERAL || !alvo.ativo) return

	const ativos = await usuarios.travarAdminsGeraisAtivos(transaction)
	if (ativos.length <= 1) {
		throw new BaseError<ApplicationErrors>('ULTIMO_ADMIN_GERAL')
	}
}

@injectable()
export class DesativarUsuario extends Handler<
	typeof DesativarUsuarioInputSchema,
	typeof DesativarUsuarioOutputSchema
> {
	readonly name = 'desativar_usuario'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = DesativarUsuarioInputSchema
	readonly outputSchema = DesativarUsuarioOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/**
			 * A si mesmo é verificado antes de tudo, e independe de ser o último: um
			 * administrador que se desativa fica trancado do lado de fora e precisa de outra
			 * pessoa para voltar. Desativar é sobre outra pessoa — sair é assunto de quem fica.
			 */
			if (!input.ativo && input.id === ctx.usuario!.id) {
				throw new BaseError<ApplicationErrors>('NAO_PODE_DESATIVAR_A_SI_MESMO')
			}

			const alvo = await this.usuarioRepository.findById(input.id, transaction)
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			if (input.ativo) {
				alvo.reativar()
			} else {
				await garantirQueNaoEOUltimoAdmin(this.usuarioRepository, alvo, transaction)
				alvo.desativar()
			}

			await this.usuarioRepository.save(alvo, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: alvo.id.value,
				clienteId: null,
				dados: { ativo: alvo.ativo },
			})

			return { id: alvo.id.value, ativo: alvo.ativo }
		})
	}
}
