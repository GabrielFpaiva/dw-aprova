import { Convite } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_INTERNOS, Papel } from '@shared/auth'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { EmailSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Sem link: a tela que consome o token (`AceitarConvite`) ainda não tem rota decidida no
 * Hub. O e-mail entrega o que hoje só existia na resposta da API — o administrador copiava
 * e repassava; agora o convidado recebe direto.
 */
function corpoDoConvite(nome: string, token: string, expiraEm: Date): string {
	return `<p>Olá, ${nome}.</p>
<p>Você foi convidado para a equipe do DW Aprova. Use este código para criar sua senha:</p>
<p><strong>${token}</strong></p>
<p>Válido até ${expiraEm.toLocaleString('pt-BR')}.</p>`
}

/**
 * `PAPEIS_INTERNOS` e não `Papel`: `CLIENTE` não opera o Hub, e convidar alguém para ser
 * cliente criaria uma conta que passa pela autenticação e não tem tela nenhuma.
 */
export const ConvidarUsuarioInputSchema = z.object({
	nome: z.string().min(1).max(120),
	email: EmailSchema,
	papel: z.enum(PAPEIS_INTERNOS),
})

export const ConvidarUsuarioOutputSchema = z.object({
	id: z.string(),
	/** A única vez que o token existe fora do navegador de quem foi convidado. */
	token: z.string(),
	expiraEm: z.date(),
})

/**
 * Abre a vaga na equipe. A conta de acesso não nasce aqui — nasce no aceite, para que
 * convite ignorado não deixe conta órfã ocupando o e-mail no reconvite.
 *
 * O token também volta na resposta, então falha no envio não deixa o administrador sem
 * saída — mas em uso normal é o e-mail que entrega o convite.
 */
@injectable()
export class ConvidarUsuario extends Handler<
	typeof ConvidarUsuarioInputSchema,
	typeof ConvidarUsuarioOutputSchema
> {
	readonly name = 'convidar_usuario'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = ConvidarUsuarioInputSchema
	readonly outputSchema = ConvidarUsuarioOutputSchema

	constructor(
		private readonly conviteRepository: ConviteRepository,
		private readonly usuarioRepository: UsuarioRepository,
		private readonly emailProvider: EmailProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { convite, token } = await this.withTransaction(ctx, async transaction => {
			if (await this.usuarioRepository.findByEmail(input.email, transaction)) {
				throw new BaseError<ApplicationErrors>('EMAIL_JA_CADASTRADO')
			}

			if (await this.conviteRepository.findPendentePorEmail(input.email, transaction)) {
				throw new BaseError<ApplicationErrors>('EMAIL_JA_CONVIDADO')
			}

			const { convite, token } = Convite.create({
				nome: input.nome,
				email: input.email,
				papel: input.papel,
				criadoPor: ctx.usuario!.id,
			})

			/**
			 * As duas consultas acima não decidem corrida nenhuma: dois convites simultâneos
			 * para o mesmo endereço leem "não existe" antes de qualquer um gravar. O índice
			 * parcial é quem arbitra, e a violação vira o mesmo erro de negócio — sem isto a
			 * segunda requisição levaria 500 por uma resposta que é esperada.
			 */
			const gravado = await tryCatchAsync(() => this.conviteRepository.insert(convite, transaction))
			if (gravado.error) {
				if (ehViolacaoDeUnicidade(gravado.error, CONSTRAINT.CONVITE_EMAIL_PENDENTE_UNICO)) {
					throw new BaseError<ApplicationErrors>('EMAIL_JA_CONVIDADO')
				}
				throw gravado.error
			}

			return { convite, token }
		})

		/** Depois do commit: envio é efeito externo, e não deve fazer o convite já gravado desfazer transação. */
		await this.emailProvider.enviar({
			para: convite.email,
			assunto: 'Você foi convidado para o DW Aprova',
			html: corpoDoConvite(convite.nome, token, convite.expiraEm),
		})

		return { id: convite.id.value, token, expiraEm: convite.expiraEm }
	}
}
