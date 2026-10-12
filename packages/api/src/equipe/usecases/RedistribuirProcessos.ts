import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, RedistribuicaoRepository, UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Individual é lote de um. Um endpoint só, porque a diferença entre a tela 66 e a 67 é
 * quantas linhas o administrador marcou — não o que acontece com elas.
 *
 * Ou a lista (`processoIds`), ou a origem (`origemId`, task 26): pela linha da equipe vão todos os
 * processos abertos de um correspondente, lidos aqui, na transação, e não da tela — o que chegou depois
 * da leitura também vai.
 */
export const RedistribuirProcessosInputSchema = z
	.object({
		/**
		 * `uuid` porque `redistribuicao.processo_id` é `uuid NOT NULL`: um id de outro formato
		 * atravessaria o usecase e só falharia no INSERT da auditoria, como um `22P02` sem
		 * tradução — ou seja, 500 no meio de uma transação que já moveu processo.
		 *
		 * A lista é deduplicada aqui e não mais adiante: id repetido geraria dois movimentos para
		 * o mesmo processo, duas linhas de auditoria para um único ato, e um `movidos: 2` que
		 * conta errado. A tabela de auditoria existe justamente para não afirmar movimento que
		 * não houve.
		 */
		processoIds: z
			.array(z.uuid())
			.min(1)
			.max(200)
			.transform(ids => [...new Set(ids)])
			.optional(),
		/** O correspondente de quem saem todos os processos abertos (task 26). */
		origemId: z.uuid().optional(),
		destinoId: z.uuid(),
	})
	.refine(e => (e.processoIds === undefined) !== (e.origemId === undefined), {
		message: 'Informe os processos ou a origem, um dos dois',
	})

export const RedistribuirProcessosOutputSchema = z.object({
	movidos: z.number(),
})

/**
 * Passa processos de financiamento para outro correspondente.
 *
 * **Uma transação só, auditoria inclusive.** Lote parcial deixa a carga inconsistente e sem
 * como reconstruir quem estava com o quê; e auditoria gravada fora da transação sobrevive ao
 * rollback, passando a afirmar um movimento que não aconteceu — pior que não ter auditoria,
 * porque parece confiável.
 *
 * O destino precisa ser correspondente ativo. Indisponível é aceito de propósito: sair do
 * rodízio automático é dizer "não me mande processo novo sozinho", e não "não posso receber
 * nada" — o administrador que atribui na mão sabe o que está fazendo.
 */
@injectable()
export class RedistribuirProcessos extends Handler<
	typeof RedistribuirProcessosInputSchema,
	typeof RedistribuirProcessosOutputSchema
> {
	readonly name = 'redistribuir_processos'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = RedistribuirProcessosInputSchema
	readonly outputSchema = RedistribuirProcessosOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly processos: ProcessosDoCorrespondente,
		private readonly redistribuicaoRepository: RedistribuicaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const destino = await this.usuarioRepository.findById(input.destinoId, transaction)
			if (!destino) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			if (destino.papel !== Papel.CORRESPONDENTE || !destino.ativo) {
				throw new BaseError<ApplicationErrors>('DESTINO_INVALIDO', {
					papel: destino.papel,
					ativo: destino.ativo,
				})
			}

			const processoIds = input.origemId
				? await this.abertosDaOrigem(input.origemId, destino.id.value, transaction)
				: (input.processoIds ?? [])

			/** Falha com `PROCESSO_NAO_ENCONTRADO` sem mover nada se algum id não serve. */
			const movimentos = await this.processos.transferir(processoIds, destino.id.value, transaction)

			await this.redistribuicaoRepository.registrar(
				movimentos.map(movimento => ({
					processoId: movimento.processoId,
					origemId: movimento.origemId,
					destinoId: destino.id.value,
					/** O autor vem da sessão, nunca da entrada: é o rastro que mentiria. */
					movidoPor: ctx.usuario!.id,
				})),
				transaction,
			)

			// A `redistribuicao` continua com uma linha por processo, que é o que a carga lê. O evento
			// é um só, da ação: para quem foi e quais processos se moveram.
			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: destino.id.value,
				clienteId: null,
				dados: {
					processoIds: movimentos.map(m => m.processoId),
					...(input.origemId ? { origemId: input.origemId } : {}),
				},
			})

			return { movidos: movimentos.length }
		})
	}

	/** A origem é correspondente (ativo ou não, como a da carteira), não é o destino, e tem o que passar. */
	private async abertosDaOrigem(
		origemId: string,
		destinoId: string,
		transaction: Transaction,
	): Promise<string[]> {
		const origem = await this.usuarioRepository.findById(origemId, transaction)
		if (!origem) throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
		if (origem.papel !== Papel.CORRESPONDENTE) {
			throw new BaseError<ApplicationErrors>('ORIGEM_INVALIDA', { papel: origem.papel })
		}
		if (origemId === destinoId) throw new BaseError<ApplicationErrors>('DESTINO_INVALIDO')
		const abertos = await this.processos.listarAbertosDe(origemId, transaction)
		if (abertos.length === 0) throw new BaseError<ApplicationErrors>('SEM_PROCESSOS_ABERTOS')
		return abertos
	}
}
