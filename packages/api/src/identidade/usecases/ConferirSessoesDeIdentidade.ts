import { logDaDecisaoQueNaoEntrou } from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarDecisaoDaIdentidade } from './AplicarDecisaoDaIdentidade'

const HORA_MS = 60 * 60 * 1000
/** Por rodada: a rotina é diária e o volume é pequeno; o resto fica para amanhã. */
const POR_RODADA = 50

export const ConferirSessoesDeIdentidadeInputSchema = z.object({ agora: z.date() })
export const ConferirSessoesDeIdentidadeOutputSchema = z.object({
	decididas: z.number(),
	apagadas: z.number(),
	falhas: z.number(),
})

/**
 * O passo da identidade na rotina diária (task 29, frente 4; plano P12):
 * - a sessão sem decisão há mais de uma hora (quem fechou o app, aviso que não chegou) é consultada e, se a Didit já
 *   decidiu, aplicada — inclusive a expirada ou abandonada, que também guarda imagem lá e sai dela na aplicação;
 * - a sessão decidida que não saiu da Didit é apagada de novo.
 *
 * Cada item que falha vai ao log e não para os outros. A falha de configuração do storage (J6) vai como ALERTA e a
 * sessão fica para a próxima rodada, sem ser apagada na Didit.
 */
@injectable()
export class ConferirSessoesDeIdentidade extends Handler<
	typeof ConferirSessoesDeIdentidadeInputSchema,
	typeof ConferirSessoesDeIdentidadeOutputSchema
> {
	readonly name = 'conferir_sessoes_de_identidade'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = ConferirSessoesDeIdentidadeInputSchema
	readonly outputSchema = ConferirSessoesDeIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly aplicar: AplicarDecisaoDaIdentidade,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const contagem = { decididas: 0, apagadas: 0, falhas: 0 }
		if (!this.provaDeVida.configurado) return contagem

		const paradas = await this.sessoes.findSemDecisaoAntesDe(
			new Date(input.agora.getTime() - HORA_MS),
			POR_RODADA,
		)
		for (const s of paradas) {
			const r = await tryCatchAsync(async () => {
				const d = await this.provaDeVida.decisao(s.sessaoDidit)
				if (!d.final) return false
				const { final: _, ...decisao } = d
				await this.aplicar.execute({ sessaoDidit: s.sessaoDidit, decisao }, ctx)
				return true
			})
			if (r.data === null) {
				contagem.falhas += 1
				console.error(`${logDaDecisaoQueNaoEntrou(r.error)} (sessão ${s.id.value})\n${erroParaOLog(r.error)}`)
			} else if (r.data) contagem.decididas += 1
		}

		for (const s of await this.sessoes.findPendentesDeApagar(POR_RODADA)) {
			const r = await tryCatchAsync(() => this.provaDeVida.apagarSessao(s.sessaoDidit))
			if (r.error) {
				contagem.falhas += 1
				console.error(`[identidade] a sessão ${s.id.value} não saiu da Didit\n${erroParaOLog(r.error)}`)
				continue
			}
			await this.withTransaction(ctx, async tx => {
				const atual = await this.sessoes.findBySessaoDiditForUpdate(s.sessaoDidit, tx)
				if (!atual) return
				atual.marcarApagada(input.agora)
				await this.sessoes.save(atual, tx)
			})
			contagem.apagadas += 1
		}
		return contagem
	}
}
