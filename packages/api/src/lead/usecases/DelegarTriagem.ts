// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import type { ApplicationErrors } from '@lead/errors'
import { exigirNaFilaDoGerente } from '@lead/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DelegarTriagemInputSchema = z.object({
	id: z.uuid(),
	correspondenteId: z.uuid(),
})

export const DelegarTriagemOutputSchema = z.object({
	correspondenteId: z.string(),
	correspondente: z.string(),
	delegadaEm: z.date(),
})

/**
 * O Gerente passa a triagem de um lead a um correspondente (task 62, decisão 5). Só correspondente
 * ativo: a delegação a quem não entra no Hub prenderia o lead numa lista que ninguém lê. Indisponível
 * serve (como na redistribuição de processos): o Gerente que escolhe na mão sabe o que faz.
 *
 * A pessoa é lida com `FOR SHARE`: a desativação dela (que devolve as triagens ao Gerente) espera esta
 * delegação, ou esta espera a desativação e vê o `ativo` falso.
 *
 * Só o lead que está na fila do Gerente (`exigirNaFilaDoGerente`, review da #187): a A02 velha
 * delegando o que saiu dela deixaria a delegação onde a C01 não a mostra.
 */
@injectable()
export class DelegarTriagem extends Handler<
	typeof DelegarTriagemInputSchema,
	typeof DelegarTriagemOutputSchema
> {
	readonly name = 'delegar_triagem'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = DelegarTriagemInputSchema
	readonly outputSchema = DelegarTriagemOutputSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly usuarioRepository: UsuarioRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const destino = await this.usuarioRepository.findByIdCompartilhado(input.correspondenteId, transaction)
			if (!destino || destino.papel !== Papel.CORRESPONDENTE || !destino.ativo) {
				throw new BaseError<ApplicationErrors>('CORRESPONDENTE_INVALIDO')
			}

			const lead = await this.leadRepository.findById(input.id, { tipo: 'TODOS' }, transaction)
			if (!lead) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			await exigirNaFilaDoGerente(lead, this.negociacoes, transaction)

			lead.delegarTriagem(destino.id.value)
			await this.leadRepository.salvarTriagem(lead, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				dados: { correspondenteId: destino.id.value, correspondenteNome: destino.nome },
			})

			return {
				correspondenteId: destino.id.value,
				correspondente: destino.nome,
				delegadaEm: lead.triagemDelegadaEm as Date,
			}
		})
	}
}
