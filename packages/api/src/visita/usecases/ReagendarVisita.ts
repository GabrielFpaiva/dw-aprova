import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { TipoLembrete } from '@visita/enums'
import { lembretesDevidos, linkDaAgendaDaVisita } from '@visita/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LembreteRepository, VisitaRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarVisitaNoAlcance } from './carregarNoAlcance'

export const ReagendarVisitaInputSchema = z.object({
	id: z.uuid(),
	inicioEm: z.coerce.date(),
	duracaoMinutos: z.coerce.number().int().min(15).max(480).optional(),
	motivo: z.string().max(500).nullish(),
})

export const ReagendarVisitaOutputSchema = z.object({
	inicioEm: z.date(),
	fimEm: z.date(),
	linkDaAgenda: z.string(),
})

/**
 * A tela 27. Move a **mesma** visita e registra a remarcação no histórico append-only —
 * uma linha nova na `visita` para cada remarcação mentiria sobre quantas vezes o cliente
 * foi ao imóvel, e a tela 22 mostra uma visita por linha.
 *
 * A fila de lembretes é trocada inteira: o aviso que aponta para a data velha morre, porque
 * deixá-lo vivo entregaria à task de notificações duas linhas contraditórias para resolver.
 */
@injectable()
export class ReagendarVisita extends Handler<
	typeof ReagendarVisitaInputSchema,
	typeof ReagendarVisitaOutputSchema
> {
	readonly name = 'reagendar_visita'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ReagendarVisitaInputSchema
	readonly outputSchema = ReagendarVisitaOutputSchema

	constructor(
		private readonly visitas: VisitaRepository,
		private readonly lembretes: LembreteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const visita = await carregarVisitaNoAlcance(this.visitas, input.id, usuario, transaction)

			const anterior = visita.reagendar(input.inicioEm, input.duracaoMinutos)

			await this.visitas.save(visita, transaction)
			await this.visitas.registrarRemarcacao(
				{
					visitaId: visita.id.value,
					inicioAnterior: anterior.inicioEm,
					fimAnterior: anterior.fimEm,
					inicioNovo: visita.inicioEm,
					fimNovo: visita.fimEm,
					motivo: input.motivo ?? null,
					remarcadoPor: usuario.id,
				},
				transaction,
			)

			await this.lembretes.cancelarPendentes(visita.id.value, transaction)
			await this.lembretes.agendar(
				visita.id.value,
				lembretesDevidos(TipoLembrete.AVISO_ALTERACAO, visita.inicioEm),
				transaction,
			)

			// A `visita_historico` continua com a remarcação completa; o evento é o que a auditoria lê.
			await this.auditar(transaction, ctx, {
				entidade: 'visita',
				entidadeId: visita.id.value,
				clienteId: visita.clienteId.value,
				dados: {
					inicioAnterior: anterior.inicioEm.toISOString(),
					inicioNovo: visita.inicioEm.toISOString(),
					motivo: input.motivo ?? null,
				},
			})

			return {
				inicioEm: visita.inicioEm,
				fimEm: visita.fimEm,
				linkDaAgenda: linkDaAgendaDaVisita(visita),
			}
		})
	}
}
