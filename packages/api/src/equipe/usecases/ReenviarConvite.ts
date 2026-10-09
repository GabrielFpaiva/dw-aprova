import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConviteRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ConvidarUsuarioOutputSchema, htmlDoConvite, linkDoConvite } from './ConvidarUsuario'

export const ReenviarConviteInputSchema = z.object({
	id: z.uuid(),
})

export const ReenviarConviteOutputSchema = ConvidarUsuarioOutputSchema

/**
 * O "Reenviar convite" da linha da D03. O `:id` é o do convite — é o que a leitura da equipe
 * põe na linha de quem ainda não aceitou.
 *
 * Reemite na mesma vaga em vez de convidar de novo: o índice de e-mail pendente recusaria o
 * segundo convite, e o vencido é justamente o caso mais comum de reenvio. O token novo
 * derruba o link do e-mail anterior.
 */
@injectable()
export class ReenviarConvite extends Handler<
	typeof ReenviarConviteInputSchema,
	typeof ReenviarConviteOutputSchema
> {
	readonly name = 'reenviar_convite'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = ReenviarConviteInputSchema
	readonly outputSchema = ReenviarConviteOutputSchema
	/** O teto do envio, como no `DespachoDeNotificacoes`: o `fetch` do Resend não tem timeout próprio. */
	limiteDoEnvioMs = 10_000

	constructor(
		private readonly conviteRepository: ConviteRepository,
		private readonly emailProvider: EmailProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { convite, token } = await this.withTransaction(ctx, async transaction => {
			const convite = await this.conviteRepository.findByIdParaAtualizar(input.id, transaction)
			if (!convite) {
				throw new BaseError<ApplicationErrors>('CONVITE_NAO_ENCONTRADO')
			}

			/** Recusa o já aceito — ver a entidade. */
			const token = convite.reemitir()
			await this.conviteRepository.save(convite, transaction)

			// O token não entra: é credencial.
			await this.auditar(transaction, ctx, {
				entidade: 'convite',
				entidadeId: convite.id.value,
				clienteId: null,
				dados: { papel: convite.papel },
			})

			return { convite, token }
		})

		/**
		 * Depois do commit, como no `ConvidarUsuario`. Antes o envio ficava dentro da transação e a falha
		 * desfazia a troca, para o link antigo não morrer sem o novo chegar a ninguém. Desde 08/10 o link
		 * novo volta na resposta para o Gerente copiar, então ele sempre chega a alguém: com o Resend em
		 * modo de teste em produção, o reenvio falhava sempre e o convite ficava sem link nenhum.
		 *
		 * Com teto: o `fetch` do Resend não tem timeout próprio, e o Gerente espera a resposta.
		 */
		const link = linkDoConvite(token, convite.email, convite.nome, convite.papel)
		const envio = await tryCatchAsync(() =>
			this.emailProvider.enviar({
				para: convite.email,
				assunto: 'Seu convite para o DW Hub',
				html: htmlDoConvite(convite.nome, link, convite.expiraEm),
				sinal: AbortSignal.timeout(this.limiteDoEnvioMs),
			}),
		)
		if (envio.error) {
			console.error('[reenviar_convite] e-mail do convite não saiu', {
				conviteId: convite.id.value,
				// o erro do Resend pode citar o e-mail do convidado (task 49)
				erro: erroParaOLog(envio.error),
			})
		}

		return { id: convite.id.value, token, expiraEm: convite.expiraEm, link, emailEnviado: !envio.error }
	}
}
