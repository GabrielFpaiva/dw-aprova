import { escopoDe } from '@cliente/objects'
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository, EnvioDoLeadRepository, LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { retirarEnvioDaDistribuicao } from './envioRetirado'

export const RegistrarContatoInputSchema = z.object({
	id: z.uuid(),
	estado: z.enum(EstadoLead),
})

export const RegistrarContatoOutputSchema = z.object({
	estado: z.enum(EstadoLead),
})

/**
 * Recebe o estado de destino em vez de "avançar um passo": a fila da tela B02 não é uma
 * esteira, e é a entidade que diz se aquele salto é legítimo. É também por aqui que um lead
 * sai de SEM_POSSIBILIDADE de volta para CONTATO_PENDENTE — retomar não é usecase próprio.
 *
 * O contato que a gerente registra tira o lead da distribuição automática (decisão do Gabriel, 22/12, review da
 * #439), como o envio à mão e o "Avançar para…"/"Voltar para…": o envio que espera o aceite acaba agora, sem contar
 * como perdido, e nenhuma passada o manda a mais ninguém. O corretor não alcança um lead na distribuição (sem
 * responsável, fora da carteira); no lead que ele aceitou, a passagem já acabou e o `encerrar` não muda nada.
 */
@injectable()
export class RegistrarContato extends Handler<
	typeof RegistrarContatoInputSchema,
	typeof RegistrarContatoOutputSchema
> {
	readonly name = 'registrar_contato'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = RegistrarContatoInputSchema
	readonly outputSchema = RegistrarContatoOutputSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly envios: EnvioDoLeadRepository,
		private readonly distribuicao: DistribuicaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/** O escopo do lead é o do cliente dele: fora da carteira responde "não encontrado". */
			const lead = await this.leadRepository.findById(input.id, escopoDe(ctx.usuario!), transaction)
			if (!lead) {
				throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			}

			lead.registrarContato(input.estado)
			await this.leadRepository.save(lead, transaction)
			// com o lead já travado pelo `findById`, na ordem da passada (lead, depois o envio e a passagem)
			const agora = new Date()
			const ultimo = await this.envios.ultimoDoLead(lead.id.value, transaction)
			const retirado = ultimo?.aguardando(agora)
				? await retirarEnvioDaDistribuicao(ultimo, agora, this.envios, transaction)
				: null
			await this.distribuicao.encerrar(lead.id.value, 'MANUAL', null, agora, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				dados: { estado: lead.estado, ...(retirado ? { retirado } : {}) },
			})

			return { estado: lead.estado }
		})
	}
}
