import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AbrirLeadInputSchema = z.object({
	clienteId: z.uuid(),
})

export const AbrirLeadOutputSchema = z.object({
	leadId: z.string(),
})

/**
 * Abre o acompanhamento comercial de quem foi bloqueado na simulação.
 *
 * É o caminho manual, do Hub. O bloqueio do bureau não passa por aqui: desemboca no
 * `AplicarResultadoDeCredito`, que abre o lead na mesma transação que trava a jornada (os papéis
 * deste usecase barrariam o app e a rotina). Aqui fica o cliente do Hub sem jornada — o cadastrado
 * antes da consulta existir e o cadastrado enquanto o bureau não está configurado.
 */
@injectable()
export class AbrirLead extends Handler<typeof AbrirLeadInputSchema, typeof AbrirLeadOutputSchema> {
	readonly name = 'abrir_lead'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR] as const
	readonly inputSchema = AbrirLeadInputSchema
	readonly outputSchema = AbrirLeadOutputSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly clienteRepository: ClienteRepository,
		private readonly jornadaRepository: JornadaRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/**
			 * O lead nasce dentro da carteira: aqui o escopo é o do cliente, porque lead
			 * ainda não existe para ter escopo próprio. Cliente de outro corretor responde o
			 * mesmo que cliente inexistente, como em `ObterCliente`.
			 */
			const cliente = await this.clienteRepository.findById(input.clienteId, transaction)
			if (!cliente || !alcanca(escopoDe(ctx.usuario!), cliente.corretorId?.value ?? null)) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
			}

			/**
			 * Dois caminhos até o lead. Cliente do app: só quem foi bloqueado na simulação — quem avança
			 * sozinho no app não é lead. Cliente do cadastro manual (A14, `origem = HUB`): não tem
			 * jornada, e o lead é o acompanhamento dele no funil comercial (A14.3 · "Abrir um lead",
			 * decisão de 22/09). Se o cliente do Hub já começou a jornada, vale a regra do app.
			 */
			const jornada = await this.jornadaRepository.findByClienteId(input.clienteId, transaction)
			const manualSemJornada = !jornada && cliente.origem === 'HUB'
			if (!manualSemJornada && jornada?.estado !== EstadoJornada.BLOQUEADO_CORRETOR) {
				throw new BaseError<ApplicationErrors>('JORNADA_NAO_BLOQUEADA')
			}

			const existente = await this.leadRepository.findByClienteId(input.clienteId, transaction)
			if (existente) {
				throw new BaseError<ApplicationErrors>('LEAD_JA_ABERTO')
			}

			/**
			 * Mesma corrida do `IdentificarCliente`, com menos tráfego: duas chamadas podem
			 * passar juntas pela checagem acima. Quem perde recebe o lead que já está lá, e
			 * o id diferente é como se sabe que foi o outro que abriu.
			 */
			const lead = Lead.create({ clienteId: input.clienteId })
			const persistido = await this.leadRepository.insertOrFind(lead, transaction)
			if (persistido.id.value !== lead.id.value) {
				throw new BaseError<ApplicationErrors>('LEAD_JA_ABERTO')
			}

			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: input.clienteId,
				dados: { estado: lead.estado },
			})

			return { leadId: lead.id.value }
		})
	}
}
