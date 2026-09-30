// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { TrilhaDeAuditoriaOutputSchema } from './TrilhaDeAuditoria'

export const HistoricoDoClienteInputSchema = z.object({ id: z.uuid() })

/** O evento da A12 sem o nome do cliente: a aba já é dele. Serve ao cliente e à negociação. */
export const HistoricoOutputSchema = z.object({
	total: z.number(),
	eventos: z.array(
		TrilhaDeAuditoriaOutputSchema.shape.eventos.element
			.omit({ cliente: true })
			// Sem autor, o evento é do cliente (pelo app) ou do sistema (rotinas): a aba diz qual.
			.extend({ autorTipo: z.enum(['USUARIO', 'CLIENTE', 'SISTEMA']) }),
	),
})

/** Os campos do evento que só o Gerente lê: a comissão do contrato (task 70, `avancar_etapa`). */
const SO_DO_GERENTE = ['comissao', 'comissaoPercentual'] as const

/**
 * O histórico como `papel` pode ler. A comissão é do Gerente (spec da task 70, "Quem vê o quê"): o
 * corretor lê o histórico da negociação e do cliente, e o evento do contrato sairia com ela (review
 * da #188). O Gerente segue lendo tudo, aqui e na A12.
 */
export function historicoPara<H extends { eventos: { dados: Record<string, unknown> }[] }>(
	historico: H,
	papel: Papel,
): H {
	if (papel === Papel.GERENTE) return historico
	return {
		...historico,
		eventos: historico.eventos.map(e => {
			if (!SO_DO_GERENTE.some(campo => campo in e.dados)) return e
			const dados = { ...e.dados }
			for (const campo of SO_DO_GERENTE) delete dados[campo]
			return { ...e, dados }
		}),
	}
}

/**
 * Aba Histórico do cliente (D05 e B16): a auditoria recortada por `cliente_id` — a "tela 24" que a
 * spec da auditoria (2026-09-18) previu. Os eventos não guardam nada sensível (`DADOS_POR_ACAO`).
 */
@injectable()
export class HistoricoDoCliente extends Handler<
	typeof HistoricoDoClienteInputSchema,
	typeof HistoricoOutputSchema
> {
	readonly name = 'hub_historico_do_cliente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = HistoricoDoClienteInputSchema
	readonly outputSchema = HistoricoOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		const historico = await this.leituras.historico(
			{ clienteId: input.id },
			quem.papel === Papel.CORRETOR ? quem.id : undefined,
		)
		if (!historico) throw new BaseError('CLIENTE_NAO_ENCONTRADO', { id: input.id })
		return historicoPara(historico, quem.papel)
	}
}
