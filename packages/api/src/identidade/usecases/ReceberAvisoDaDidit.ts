import { falhaPassageira, logDaDecisaoQueNaoEntrou } from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { type ProvaDeVidaErrors, ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarDecisaoDaIdentidade } from './AplicarDecisaoDaIdentidade'

export const ReceberAvisoDaDiditInputSchema = z.object({
	session_id: z.string().min(1),
	event_id: z.string().min(1),
})
export const ReceberAvisoDaDiditOutputSchema = z.object({ recebido: z.literal(true) })

/**
 * O aviso da Didit, com a assinatura já conferida (`avisoDaDidit`). O corpo não decide nada: a decisão vem da API
 * da Didit. O `event_id` se repete nas novas tentativas dela, e o evento já tratado é ignorado; ele só é gravado
 * **depois** de tratar, para a nova tentativa de um aviso que falhou (503) ser tratada. Sessão desconhecida
 * responde 200, senão a Didit repetiria para sempre. `somente-leitura` (P11): quem audita é o
 * `AplicarDecisaoDaIdentidade`.
 *
 * A falha que passa sozinha (a Didit ou o storage fora do ar, J6) vira 503 `PROVA_DE_VIDA_INDISPONIVEL`: a Didit
 * repete o aviso perto de 1 e de 5 minutos depois, e a consulta do app e a rotina são a outra rede.
 */
@injectable()
export class ReceberAvisoDaDidit extends Handler<
	typeof ReceberAvisoDaDiditInputSchema,
	typeof ReceberAvisoDaDiditOutputSchema
> {
	readonly name = 'receber_aviso_da_didit'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = ReceberAvisoDaDiditInputSchema
	readonly outputSchema = ReceberAvisoDaDiditOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly aplicar: AplicarDecisaoDaIdentidade,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const sessao = await this.sessoes.findBySessaoDidit(input.session_id, ctx.tx)
		if (!sessao || sessao.decidida || sessao.jaRecebeu(input.event_id)) return { recebido: true }

		try {
			const decisao = await this.provaDeVida.decisao(input.session_id)
			if (decisao.final) {
				const { final: _, ...final } = decisao
				await this.aplicar.execute({ sessaoDidit: input.session_id, decisao: final }, ctx)
			}
		} catch (erro) {
			if (!falhaPassageira(erro) || (erro instanceof BaseError && erro.code === 'PROVA_DE_VIDA_INDISPONIVEL'))
				throw erro
			// o storage fora do ar ou mal configurado: a Didit repete o aviso
			const indisponivel = new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_INDISPONIVEL')
			indisponivel.cause = erro
			console.error(`${logDaDecisaoQueNaoEntrou(erro)}\n${erroParaOLog(erro)}`)
			throw indisponivel
		}

		await this.withTransaction(ctx, async tx => {
			const atual = await this.sessoes.findBySessaoDiditForUpdate(input.session_id, tx)
			if (!atual) return
			atual.registrarAviso(input.event_id)
			await this.sessoes.save(atual, tx)
		})
		return { recebido: true }
	}
}
