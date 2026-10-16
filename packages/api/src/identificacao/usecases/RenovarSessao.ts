// packages/api/src/identificacao/usecases/RenovarSessao.ts
import type { ApplicationErrors } from '@identificacao/errors'
import { hashDe } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoRepository } from '@identificacao/repositories'
import { emitirTokenDeCliente } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RenovarSessaoInputSchema = z.object({ refreshToken: z.string().min(20).max(200) })

export const RenovarSessaoOutputSchema = z.object({
	token: z.string(),
	expiraEm: z.date(),
	refreshToken: z.string(),
	refreshExpiraEm: z.date(),
})

/**
 * Token curto novo sem código (rota 5, decisão de 15/10), com rotação do refresh.
 *
 * Um refresh já substituído usado de novo quer dizer que duas partes têm o mesmo token: o dono legítimo e um
 * ladrão. Não dá para saber qual é qual, então **todas** as sessões do cliente caem, e as duas partes voltam ao
 * código por e-mail. A transação devolve um marcador (não lança) para que a revogação seja gravada, e o erro é
 * lançado fora dela; senão o rollback a desfaria.
 *
 * **O alarme dispara uma vez.** Só reaproveitar uma substituída que ainda está vigente (nem revogada, nem vencida)
 * derruba as sessões. A mesma chamada de novo, ou uma substituída que já venceu, é só `SESSAO_INVALIDA`, sem efeito
 * nem alarme: senão quem tem um refresh velho no bolso poderia derrubar o cliente de novo a cada tentativa.
 *
 * **A repetição de 30 segundos não é alarme** (`TOLERANCIA_DA_REPETICAO_MS`): o app que perdeu a resposta tenta de
 * novo com o mesmo refresh. Se a seguinte ainda não foi usada, sai um par novo e a seguinte cai. O custo aceito:
 * quem roubar o refresh e usar nesses 30 segundos derruba a seguinte do dono, que volta ao código sem alarme.
 */
@injectable()
export class RenovarSessao extends Handler<
	typeof RenovarSessaoInputSchema,
	typeof RenovarSessaoOutputSchema
> {
	readonly name = 'renovar_sessao'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = RenovarSessaoInputSchema
	readonly outputSchema = RenovarSessaoOutputSchema

	constructor(private readonly sessoes: SessaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		const resultado = await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findByRefreshHashForUpdate(hashDe(input.refreshToken), tx)
			if (!sessao) return { invalida: true as const, reaproveitada: false }
			if (sessao.foiSubstituida) {
				if (!sessao.vigente(agora)) return { invalida: true as const, reaproveitada: false }
				const anterior = await this.sessoes.findByIdForUpdate(sessao.seguinteId as string, tx)
				if (anterior && sessao.toleraRepeticao(anterior, agora)) {
					const { seguinte, refreshToken } = sessao.renovarNaRepeticao(anterior, agora)
					await this.sessoes.save(anterior, tx)
					await this.sessoes.save(sessao, tx)
					await this.sessoes.save(seguinte, tx)
					await this.auditar(tx, ctx, {
						entidade: 'cliente',
						entidadeId: sessao.clienteId,
						clienteId: sessao.clienteId,
						dados: { sessaoId: seguinte.id.value, repetida: true },
					})
					return {
						invalida: false as const,
						clienteId: sessao.clienteId,
						sessaoId: seguinte.id.value,
						refreshToken,
						refreshExpiraEm: seguinte.expiraEm,
					}
				}
				const revogadas = await this.sessoes.revogarDoCliente(sessao.clienteId, agora, tx)
				await this.auditar(tx, ctx, {
					entidade: 'cliente',
					entidadeId: sessao.clienteId,
					clienteId: sessao.clienteId,
					dados: { revogadas },
				})
				return { invalida: true as const, reaproveitada: true }
			}
			const { seguinte, refreshToken } = sessao.renovar(agora)
			await this.sessoes.save(sessao, tx)
			await this.sessoes.save(seguinte, tx)
			await this.sessoes.apagarVencidasDoCliente(sessao.clienteId, agora, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: sessao.clienteId,
				clienteId: sessao.clienteId,
				dados: { sessaoId: seguinte.id.value },
			})
			return {
				invalida: false as const,
				clienteId: sessao.clienteId,
				sessaoId: seguinte.id.value,
				refreshToken,
				refreshExpiraEm: seguinte.expiraEm,
			}
		})
		if (resultado.invalida) {
			if (resultado.reaproveitada)
				console.warn('[api] alarme: refresh do app reaproveitado; sessões revogadas')
			throw new BaseError<ApplicationErrors>('SESSAO_INVALIDA')
		}
		const { token, expiraEm } = await emitirTokenDeCliente(resultado.clienteId, resultado.sessaoId)
		return {
			token,
			expiraEm,
			refreshToken: resultado.refreshToken,
			refreshExpiraEm: resultado.refreshExpiraEm,
		}
	}
}
