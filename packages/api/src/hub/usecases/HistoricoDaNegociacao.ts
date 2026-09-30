// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { HistoricoOutputSchema, historicoPara } from './HistoricoDoCliente'

export const HistoricoDaNegociacaoInputSchema = z.object({ id: z.uuid() })

/**
 * Aba Histórico da negociação (B08): a auditoria da negociação e do que nasceu dela — interesse de
 * origem, visitas dele, processos, simulações, solicitações, documentos anexados sob ela e o
 * financeiro (task 68).
 */
@injectable()
export class HistoricoDaNegociacao extends Handler<
	typeof HistoricoDaNegociacaoInputSchema,
	typeof HistoricoOutputSchema
> {
	readonly name = 'hub_historico_da_negociacao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = HistoricoDaNegociacaoInputSchema
	readonly outputSchema = HistoricoOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		const historico = await this.leituras.historico(
			{ negociacaoId: input.id },
			quem.papel === Papel.CORRETOR ? quem.id : undefined,
		)
		if (!historico) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA', { id: input.id })
		return historicoPara(historico, quem.papel)
	}
}
