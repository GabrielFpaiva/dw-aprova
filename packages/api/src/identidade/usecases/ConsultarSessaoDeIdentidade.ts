import { SITUACOES_DA_IDENTIDADE } from '@identidade/entities'
import type { ApplicationErrors } from '@identidade/errors'
import { falhaPassageira } from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import type { AuthErrors } from '@shared/auth'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarDecisaoDaIdentidade } from './AplicarDecisaoDaIdentidade'

export const ConsultarSessaoDeIdentidadeInputSchema = z.object({})
export const ConsultarSessaoDeIdentidadeOutputSchema = z.object({ situacao: z.enum(SITUACOES_DA_IDENTIDADE) })

const AGUARDANDO = { situacao: 'AGUARDANDO' as const }

/** O código do erro, que é seguro: os detalhes do `BaseError` nunca vão para o log (`erroParaOLog`). */
const codigoDe = (erro: unknown) => (erro instanceof BaseError ? erro.code : 'erro')

/**
 * A tela de espera do app (04E) pergunta a cada 3 s. A resposta sai da sessão gravada; sem decisão, a API pergunta
 * à Didit no máximo a cada 5 s por sessão, para não depender só do aviso (spec). `somente-leitura` (plano P11): a
 * auditoria é do `AplicarDecisaoDaIdentidade`, chamado só com a decisão final. A Didit ou o storage fora do ar
 * respondem `AGUARDANDO` (J6: falha passageira): o app segue esperando, e o erro vai para o log.
 */
@injectable()
export class ConsultarSessaoDeIdentidade extends Handler<
	typeof ConsultarSessaoDeIdentidadeInputSchema,
	typeof ConsultarSessaoDeIdentidadeOutputSchema
> {
	readonly name = 'consultar_sessao_de_identidade'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = ConsultarSessaoDeIdentidadeInputSchema
	readonly outputSchema = ConsultarSessaoDeIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly aplicar: AplicarDecisaoDaIdentidade,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const ultima = await this.sessoes.findUltimaDoCliente(clienteId, ctx.tx)
		if (!ultima) throw new BaseError<ApplicationErrors>('SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA')
		if (ultima.decidida) return { situacao: ultima.situacao }

		const agora = new Date()
		const liberada = await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findBySessaoDiditForUpdate(ultima.sessaoDidit, tx)
			if (!sessao || sessao.decidida || !sessao.podeConsultar(agora)) return false
			sessao.marcarConsulta(agora)
			await this.sessoes.save(sessao, tx)
			return true
		})
		if (!liberada) return AGUARDANDO

		const lida = await tryCatchAsync(() => this.provaDeVida.decisao(ultima.sessaoDidit))
		if (lida.data === null) {
			console.error(`[identidade] decisão da Didit indisponível\n${erroParaOLog(lida.error)}`)
			return AGUARDANDO
		}
		if (!lida.data.final) return AGUARDANDO
		const { final: _, ...decisao } = lida.data
		const aplicada = await tryCatchAsync(() =>
			this.aplicar.execute({ sessaoDidit: ultima.sessaoDidit, decisao }, ctx),
		)
		if (aplicada.data === null) {
			if (!falhaPassageira(aplicada.error)) throw aplicada.error
			console.error(
				`[identidade] a decisão da Didit não entrou agora (${codigoDe(aplicada.error)}); a próxima consulta tenta de novo\n${erroParaOLog(aplicada.error)}`,
			)
			return AGUARDANDO
		}
		return aplicada.data
	}
}
