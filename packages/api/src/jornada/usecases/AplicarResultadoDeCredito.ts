// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { ResultadoConsulta } from '@credito/enums'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AplicarResultadoDeCreditoInputSchema = z.object({
	clienteId: z.uuid(),
	resultado: z.enum(ResultadoConsulta),
	/** Veio da rotina, depois de uma consulta sem resposta. Decide o aviso de "resolvida". */
	reconsulta: z.boolean().default(false),
})

export const AplicarResultadoDeCreditoOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
	/** A jornada mudou agora. `false` para `FALHOU` e para resultado que chegou tarde. */
	aplicado: z.boolean(),
	/** O lead do bloqueio: o que esta chamada abriu, ou o que já existia. */
	leadId: z.string().nullable(),
})

/**
 * O resultado da consulta de crédito na jornada — um passo, três chamadores (Hub, app, rotina).
 *
 * | Resultado   | Jornada                                  | Lead |
 * |-------------|------------------------------------------|------|
 * | `LIBERADO`  | `serasaLiberou()` → `PODE_CONTINUAR`     | —    |
 * | `BLOQUEADO` | `serasaBloqueou()` → `BLOQUEADO_CORRETOR`| abre |
 * | `FALHOU`    | fica em `CPF_INFORMADO`                  | —    |
 *
 * Só aplica sobre `CPF_INFORMADO`. Resultado que chega depois — a reconsulta correndo junto de
 * uma nova tentativa, o bloqueio repetido — não mexe em jornada que já andou, e nunca abre
 * segundo lead. A trava da jornada (`FOR UPDATE`) enfileira as chamadas simultâneas.
 *
 * O lead nasce pela entidade e pelo `insertOrFind`, e não pelo usecase `AbrirLead`: os papéis e o
 * escopo dele barram o app e a rotina. O rastro é o evento desta ação, com o `leadId`. O
 * responsável pelo lead é o corretor do cliente — o lead não tem dono próprio.
 *
 * `publico` porque não tem rota: quem autoriza é quem chama, como no `IniciarJornada`.
 */
@injectable()
export class AplicarResultadoDeCredito extends Handler<
	typeof AplicarResultadoDeCreditoInputSchema,
	typeof AplicarResultadoDeCreditoOutputSchema
> {
	readonly name = 'aplicar_resultado_de_credito'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = AplicarResultadoDeCreditoInputSchema
	readonly outputSchema = AplicarResultadoDeCreditoOutputSchema

	constructor(
		private readonly jornadas: JornadaRepository,
		private readonly leads: LeadRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const jornada = await this.jornadas.findByClienteIdForUpdate(input.clienteId, tx)
			if (!jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')

			const aplicado =
				jornada.estado === EstadoJornada.CPF_INFORMADO && input.resultado !== ResultadoConsulta.FALHOU
			let leadId: string | null = null

			if (aplicado && input.resultado === ResultadoConsulta.LIBERADO) {
				jornada.serasaLiberou()
				await this.jornadas.save(jornada, tx)
			}
			if (aplicado && input.resultado === ResultadoConsulta.BLOQUEADO) {
				jornada.serasaBloqueou()
				await this.jornadas.save(jornada, tx)
				leadId = (await this.leads.insertOrFind(Lead.create({ clienteId: input.clienteId }), tx)).id.value
			}
			if (!aplicado && jornada.estado === EstadoJornada.BLOQUEADO_CORRETOR) {
				leadId = (await this.leads.findByClienteId(input.clienteId, tx))?.id.value ?? null
			}

			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId: input.clienteId,
				dados: { resultado: input.resultado, reconsulta: input.reconsulta, aplicado, leadId },
			})

			/** A tela de documento depende da renda, que é do cliente (spec 2026-09-28). */
			const renda = (await this.clientes.findById(input.clienteId, tx))?.renda?.tipo ?? null
			return { estado: jornada.estado, telaAtual: jornada.telaAtual(renda), aplicado, leadId }
		})
	}
}
