// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { HistoricoOutputSchema, historicoPara } from './HistoricoDoCliente'

export const HistoricoDoProcessoInputSchema = z.object({ id: z.uuid() })

/**
 * Aba Histórico do processo (C02, task 19): a auditoria do processo, das simulações e dos retornos dele e
 * dos documentos da negociação dele, do mais recente. É do correspondente com a negociação atribuída; quem
 * a recebe numa redistribuição lê a trilha inteira. Só leitura: abrir a aba não grava evento. A comissão
 * do contrato não sai (`historicoPara`, spec da task 70): o correspondente não a lê.
 */
@injectable()
export class HistoricoDoProcesso extends Handler<
	typeof HistoricoDoProcessoInputSchema,
	typeof HistoricoOutputSchema
> {
	readonly name = 'hub_historico_do_processo'
	readonly auditoria = 'somente-leitura'
	/** E a gerente, que abre a C02 de qualquer processo (21/12). */
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = HistoricoDoProcessoInputSchema
	readonly outputSchema = HistoricoOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		const historico = await this.leituras.historicoDoProcesso(
			input.id,
			quem.papel === Papel.GERENTE ? null : quem.id,
		)
		if (!historico) throw new BaseError('PROCESSO_NAO_ENCONTRADO', { id: input.id })
		return historicoPara(historico, quem.papel)
	}
}
