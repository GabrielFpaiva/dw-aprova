import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConviteRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ConvidarUsuarioOutputSchema, corpoDoConvite } from './ConvidarUsuario'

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
		return this.withTransaction(ctx, async transaction => {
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

			/**
			 * Dentro da transação, ao contrário do `ConvidarUsuario`: aqui o token novo derruba o
			 * antigo. Se o envio falhar depois do commit, o link antigo já morreu e o novo não chegou
			 * a ninguém. Enviando antes, a falha desfaz a troca e o link antigo continua valendo.
			 *
			 * Com teto: a linha travada e a conexão ficam presas só até `limiteDoEnvioMs`, e o
			 * estouro também desfaz a troca. Resta o caso raro de o provedor aceitar e o commit
			 * falhar: chega um link que não vale, e o antigo continua valendo.
			 */
			await this.emailProvider.enviar({
				para: convite.email,
				assunto: 'Seu convite para o DW Hub',
				html: corpoDoConvite(convite.nome, token, convite.email, convite.expiraEm, convite.papel),
				sinal: AbortSignal.timeout(this.limiteDoEnvioMs),
			})

			return { id: convite.id.value, token, expiraEm: convite.expiraEm }
		})
	}
}
