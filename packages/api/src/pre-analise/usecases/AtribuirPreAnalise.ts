// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import type { ApplicationErrors } from '@pre-analise/errors'
import { trocaNaTrilha } from '@pre-analise/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AtribuirPreAnaliseInputSchema = z.object({
	id: z.uuid(),
	correspondenteId: z.uuid(),
})

export const AtribuirPreAnaliseOutputSchema = z.object({
	correspondenteId: z.string(),
	correspondente: z.string(),
})

/**
 * O Gerente dá a pré-análise órfã a um correspondente (task 106.5, E-3b, decisão do P.O. de 22/10), no molde da
 * `DelegarTriagem`. O destino é correspondente **ativo**; disponível não é exigido, porque é escolha do Gerente.
 *
 * Ordem de travas (E-9, `usuario` antes de `pre_analise`): lê o destino com `for share` (a saída dele espera esta
 * atribuição, ou esta espera a saída e vê o `ativo` falso), e só então trava a pré-análise, por último, sem ler
 * `usuario` depois. Ordem das recusas (orquestradora): o papel (no `autorizar`), o estado da pré-análise reconferido
 * sob a trava (não existe; encerrada, que vence o dono; já atribuída), e só então o destino, pelo que foi lido antes da
 * trava. Recusa não grava nem deixa trilha.
 */
@injectable()
export class AtribuirPreAnalise extends Handler<
	typeof AtribuirPreAnaliseInputSchema,
	typeof AtribuirPreAnaliseOutputSchema
> {
	readonly name = 'atribuir_pre_analise'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = AtribuirPreAnaliseInputSchema
	readonly outputSchema = AtribuirPreAnaliseOutputSchema

	constructor(
		private readonly preAnalises: PreAnaliseRepository,
		private readonly usuarios: UsuarioRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const destino = await this.usuarios.findByIdCompartilhado(input.correspondenteId, transaction)

			const preAnalise = await this.preAnalises.findByIdForUpdate(input.id, transaction)
			if (!preAnalise) throw new BaseError<ApplicationErrors>('PRE_ANALISE_NAO_ENCONTRADA', { id: input.id })
			if (!preAnalise.aberta) throw new BaseError<ApplicationErrors>('PRE_ANALISE_ENCERRADA')
			if (preAnalise.correspondenteId !== null)
				throw new BaseError<ApplicationErrors>('PRE_ANALISE_JA_ATRIBUIDA')
			if (!destino || destino.papel !== Papel.CORRESPONDENTE || !destino.ativo) {
				throw new BaseError<ApplicationErrors>('CORRESPONDENTE_INVALIDO')
			}

			preAnalise.atribuir(destino.id.value)
			await this.preAnalises.save(preAnalise, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'pre_analise',
				entidadeId: preAnalise.id.value,
				clienteId: preAnalise.clienteId.value,
				dados: {
					preAnalise: trocaNaTrilha({
						correspondenteAntes: null,
						correspondenteDepois: destino.id.value,
						ficouOrfa: false,
					}),
				},
			})

			return { correspondenteId: destino.id.value, correspondente: destino.nome }
		})
	}
}
