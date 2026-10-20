import { apagarNaDidit, logDaDecisaoQueNaoEntrou } from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { falhaDaDiditInteira, ProvaDeVidaProvider } from '@shared/provaDeVida'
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
/**
 * O tempo da identidade na rotina (review do Codex na #300): o resumo diário das 8 h vem depois deste passo, e cada
 * ida à Didit pode levar até 15 s (`AbortSignal.timeout` do adaptador). Nenhuma ida começa depois de 20 s. A última
 * ainda pode aplicar uma decisão (reler a decisão, baixar até duas imagens e gravar no storage), então o atraso do
 * resumo fica em menos de um minuto, e não em minutos. (O `pg_net` desistir não para a API: o trabalho termina.)
 */
const ORCAMENTO_MS = 20_000

export const ConferirSessoesDeIdentidadeInputSchema = z.object({
	agora: z.date(),
	/** Só os testes mudam: a fila anda pela última ida à Didit. */
	porRodada: z.number().int().positive().optional(),
})
export const ConferirSessoesDeIdentidadeOutputSchema = z.object({
	decididas: z.number(),
	apagadas: z.number(),
	falhas: z.number(),
})

/**
 * O passo da identidade na rotina diária (task 29, frente 4; plano P12):
 * - a sessão sem decisão há mais de uma hora (quem fechou o app, aviso que não chegou) é consultada e, se a Didit já
 *   decidiu, aplicada — inclusive a expirada ou abandonada, que também guarda imagem lá e sai dela na aplicação;
 * - a sessão decidida que não saiu da Didit é apagada de novo, com o User do cliente (`apagarNaDidit`).
 *
 * Cada item que falha vai ao log e não para os outros. A falha de configuração do storage (J6) vai como ALERTA e a
 * sessão fica para a próxima rodada, sem ser apagada na Didit.
 *
 * Review do Codex na #300:
 * - **A fila anda.** Cada ida à Didit fica registrada (`consultada_em`), e as duas filas começam pela que foi há mais
 *   tempo: a que não decidiu e a exclusão que falhou vão para o fim, e as de trás chegam a vez.
 * - **A Didit inteira fora do ar para a rodada** na primeira falha (`falhaDaDiditInteira`), e nenhuma ida começa
 *   depois do orçamento. O 404 é da sessão (aberta com outra chave, apagada no console): ela vai para o fim e a rodada
 *   segue (revisor da #300).
 * - **A falha do banco depois de a Didit apagar** conta como falha e segue; a próxima rodada repete a exclusão (o 404
 *   da Didit é sucesso) e registra.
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

	/** O relógio do orçamento, monotônico; os testes trocam. */
	relogioMs: () => number = () => performance.now()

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
		const porRodada = input.porRodada ?? POR_RODADA
		const inicio = this.relogioMs()
		const temTempo = () => this.relogioMs() - inicio < ORCAMENTO_MS

		const paradas = await this.sessoes.findSemDecisaoAntesDe(
			new Date(input.agora.getTime() - HORA_MS),
			porRodada,
		)
		for (const s of paradas) {
			if (!temTempo()) break
			const lida = await tryCatchAsync(() => this.provaDeVida.decisao(s.sessaoDidit))
			if (lida.data === null) {
				contagem.falhas += 1
				await this.registrarIda(s.sessaoDidit, input.agora, ctx)
				// a Didit inteira fora do ar para a rodada; o 404 é da sessão, e a rodada segue (revisor da #300)
				const inteira = falhaDaDiditInteira(lida.error)
				console.error(
					`[identidade] ${inteira ? 'a Didit não respondeu; a rodada para aqui' : 'a Didit não achou a sessão'} (sessão ${s.id.value})\n${erroParaOLog(lida.error)}`,
				)
				if (inteira) break
				continue
			}
			if (!lida.data.final) {
				await this.registrarIda(s.sessaoDidit, input.agora, ctx)
				continue
			}
			const { final: _, ...decisao } = lida.data
			const aplicada = await tryCatchAsync(() =>
				this.aplicar.execute({ sessaoDidit: s.sessaoDidit, decisao }, ctx),
			)
			if (aplicada.data === null) {
				contagem.falhas += 1
				console.error(
					`${logDaDecisaoQueNaoEntrou(aplicada.error)} (sessão ${s.id.value})\n${erroParaOLog(aplicada.error)}`,
				)
				await this.registrarIda(s.sessaoDidit, input.agora, ctx)
			} else contagem.decididas += 1
		}

		for (const s of await this.sessoes.findPendentesDeApagar(porRodada)) {
			if (!temTempo()) break
			// a sessão e o User do cliente: só conta como apagada com os dois (revisor da #300)
			const r = await tryCatchAsync(() =>
				apagarNaDidit(this.provaDeVida, { sessaoDidit: s.sessaoDidit, clienteId: s.clienteId.value }),
			)
			if (r.error) {
				contagem.falhas += 1
				console.error(
					`[identidade] a sessão ${s.id.value} não saiu da Didit; a rodada para aqui\n${erroParaOLog(r.error)}`,
				)
				await this.registrarIda(s.sessaoDidit, input.agora, ctx)
				break
			}
			const registrada = await tryCatchAsync(() =>
				this.withTransaction(ctx, async tx => {
					const atual = await this.sessoes.findBySessaoDiditForUpdate(s.sessaoDidit, tx)
					if (!atual) return
					atual.marcarApagada(input.agora)
					await this.sessoes.save(atual, tx)
				}),
			)
			if (registrada.error) {
				contagem.falhas += 1
				console.error(
					`[identidade] a sessão ${s.id.value} saiu da Didit, mas o registro falhou\n${erroParaOLog(registrada.error)}`,
				)
				continue
			}
			contagem.apagadas += 1
		}
		return contagem
	}

	/**
	 * A ida à Didit sem resultado vai para o fim da fila (`consultada_em`). Falhar aqui não muda a rodada: a sessão só
	 * volta antes na próxima.
	 */
	private async registrarIda(sessaoDidit: string, agora: Date, ctx: ExecutionContext): Promise<void> {
		const r = await tryCatchAsync(() =>
			this.withTransaction(ctx, async tx => {
				const atual = await this.sessoes.findBySessaoDiditForUpdate(sessaoDidit, tx)
				if (!atual) return
				atual.marcarConsulta(agora)
				await this.sessoes.save(atual, tx)
			}),
		)
		if (r.error) console.error(`[identidade] a ida à Didit não ficou registrada\n${erroParaOLog(r.error)}`)
	}
}
