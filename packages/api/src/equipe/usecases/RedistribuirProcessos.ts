import type { Usuario } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, RedistribuicaoRepository, UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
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
		/**
		 * Pela lista: o correspondente que a tela via nos processos, `null` para "sem correspondente" (revisão da #441).
		 * Presente e diferente do de agora, depois da trava, é 409 `CORRESPONDENTE_MUDOU`, sem mover nada.
		 */
		correspondenteEsperadoId: z.uuid().nullable().optional(),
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
			/**
			 * Pela origem (task 26), origem e destino travados na ordem do id, a mesma do `DesativarUsuario` e
			 * da `transferirCarteira`, antes de ler os abertos (review da #256, seção 1 da `revisar-pr`, "Trava
			 * de linha pela metade"). Sem isso, a desativação da origem ou outro "Redistribuir" dela, que travam
			 * a origem, terminavam e este passava por cima com a lista lida antes. Pela lista (a tela 66/67), sem
			 * trava, como sempre: os ids vêm escolhidos.
			 */
			const travados = new Map<string, Usuario | null>()
			if (input.origemId) {
				for (const id of [...new Set([input.origemId, input.destinoId])].sort())
					travados.set(id, await this.usuarioRepository.findByIdTravado(id, transaction))
			}
			const destino = input.origemId
				? (travados.get(input.destinoId) ?? null)
				: await this.usuarioRepository.findById(input.destinoId, transaction)
			if (!destino) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			if (destino.papel !== Papel.CORRESPONDENTE || !destino.ativo) {
				throw new BaseError<ApplicationErrors>('DESTINO_INVALIDO', {
					papel: destino.papel,
					ativo: destino.ativo,
				})
			}

			const origem = input.origemId
				? this.origemValida(travados.get(input.origemId) ?? null, input.origemId, destino.id.value)
				: null
			/**
			 * Pela origem, as linhas são lidas `for update` pela origem e movidas só se ainda forem dela (review da
			 * #256, Codex P1): quem move pela lista não trava a origem, e o processo que ele passou adiante não volta.
			 * Pela lista, falha com `PROCESSO_NAO_ENCONTRADO` sem mover nada se algum id não serve.
			 */
			const movimentos = origem
				? await this.processos.transferirDaOrigem(origem.id.value, destino.id.value, transaction)
				: await this.processos.transferir(
						input.processoIds ?? [],
						destino.id.value,
						transaction,
						input.correspondenteEsperadoId,
					)
			if (origem && movimentos.length === 0) throw new BaseError<ApplicationErrors>('SEM_PROCESSOS_ABERTOS')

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
				// os nomes da época, como na `transferir_carteira`: a A12 diz de quem para quem sem outra leitura
				dados: {
					processoIds: movimentos.map(m => m.processoId),
					destinoNome: destino.nome,
					...(origem ? { origemId: origem.id.value, origemNome: origem.nome } : {}),
				},
			})

			return { movidos: movimentos.length }
		})
	}

	/** A origem é correspondente (ativo ou não, como a da carteira), não é o destino, e tem o que passar. */
	/** `origem` já travada pelo `handle`: quem a segurava (a desativação, outro "Redistribuir") terminou. */
	private origemValida(origem: Usuario | null, origemId: string, destinoId: string): Usuario {
		if (!origem) throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
		if (origem.papel !== Papel.CORRESPONDENTE) {
			throw new BaseError<ApplicationErrors>('ORIGEM_INVALIDA', { papel: origem.papel })
		}
		if (origemId === destinoId) throw new BaseError<ApplicationErrors>('DESTINO_INVALIDO')
		return origem
	}
}
