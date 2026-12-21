// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository } from '@lead/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const PausarPorFaltaDeRespostaInputSchema = z.object({
	corretorId: z.uuid(),
	/** Quantos envios seguidos ficaram sem resposta (o número das regras). */
	perdidos: z.number().int().positive(),
	/** A próxima abertura: ele volta sozinho, sem gravação, quando a hora passa. */
	ate: z.date(),
})

export const PausarPorFaltaDeRespostaOutputSchema = z.object({ pausadaAte: z.date() })

/**
 * O corretor que perdeu envios seguidos sem responder sai da distribuição até a próxima abertura (decisão do Cauet,
 * 21/12): o lead não fica rodando entre quem não está olhando. Ele recebe um aviso (`DISTRIBUICAO_PAUSADA`) dizendo por
 * quê, e volta com um toque no selo da barra (`DefinirPausaNaDistribuicao`, `VOLTAR`) ou sozinho na abertura.
 *
 * Só a rotina chama (`RodarDistribuicao`), com a linha do corretor travada e a conta relida.
 */
@injectable()
export class PausarPorFaltaDeResposta extends Handler<
	typeof PausarPorFaltaDeRespostaInputSchema,
	typeof PausarPorFaltaDeRespostaOutputSchema
> {
	readonly name = 'pausar_por_falta_de_resposta'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = PausarPorFaltaDeRespostaInputSchema
	readonly outputSchema = PausarPorFaltaDeRespostaOutputSchema

	constructor(private readonly distribuicao: DistribuicaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			await this.distribuicao.pausar(input.corretorId, 'AUTOMATICA', new Date(), input.ate, tx)
			await this.auditar(tx, ctx, {
				entidade: 'usuario',
				entidadeId: input.corretorId,
				clienteId: null,
				dados: { perdidos: input.perdidos, pausadaAte: input.ate.toISOString() },
			})
			return { pausadaAte: input.ate }
		})
	}
}
