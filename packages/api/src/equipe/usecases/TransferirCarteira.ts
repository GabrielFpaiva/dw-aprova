import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CarteiraDoCorretor, type CarteiraMovida, UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const TransferirCarteiraInputSchema = z.object({
	/** O corretor de origem, pelo caminho (`/equipe/:id/carteira`). */
	id: z.uuid(),
	destinoId: z.uuid(),
})

export const TransferirCarteiraOutputSchema = z.object({
	movidos: z.object({
		clientes: z.number(),
		negociacoes: z.number(),
		interesses: z.number(),
		visitas: z.number(),
	}),
})

/**
 * O destino é corretor ativo e não é a própria origem; a origem é corretor, ativo ou não — é assim
 * que se destrava a carteira de quem saiu antes da fase 2B. Mora aqui, e `DesativarUsuario` a
 * chama, pelo mesmo motivo de `garantirQueNaoEOUltimoDono`: duas cópias da regra acabam divergindo.
 */
export async function transferirCarteira(
	usuarios: UsuarioRepository,
	carteira: CarteiraDoCorretor,
	origemId: string,
	destinoId: string,
	transaction: Transaction,
): Promise<CarteiraMovida> {
	const origem = await usuarios.findById(origemId, transaction)
	if (!origem) throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
	if (origem.papel !== Papel.CORRETOR) {
		throw new BaseError<ApplicationErrors>('ORIGEM_INVALIDA', { papel: origem.papel })
	}

	const destino = await usuarios.findById(destinoId, transaction)
	if (!destino) throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
	if (destino.papel !== Papel.CORRETOR || !destino.ativo || destino.id.value === origemId) {
		throw new BaseError<ApplicationErrors>('DESTINO_INVALIDO', { papel: destino.papel, ativo: destino.ativo })
	}

	return carteira.transferir(origemId, destinoId, transaction)
}

/**
 * Passa a carteira de um corretor a outro (spec do Hub sem admin, "Quando um corretor sai"):
 * clientes, negociações ativas, interesses vivos e visitas agendadas, de uma vez. A negociação
 * mantém o correspondente. Uma transação só, auditoria inclusive — o molde de `RedistribuirProcessos`.
 */
@injectable()
export class TransferirCarteira extends Handler<
	typeof TransferirCarteiraInputSchema,
	typeof TransferirCarteiraOutputSchema
> {
	readonly name = 'transferir_carteira'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.DONO] as const
	readonly inputSchema = TransferirCarteiraInputSchema
	readonly outputSchema = TransferirCarteiraOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly carteira: CarteiraDoCorretor,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const movidos = await transferirCarteira(
				this.usuarioRepository,
				this.carteira,
				input.id,
				input.destinoId,
				transaction,
			)

			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: input.id,
				clienteId: null,
				dados: { destinoId: input.destinoId, ...movidos },
			})

			return { movidos }
		})
	}
}
