import { Convite } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_CONVIDAVEIS, Papel } from '@shared/auth'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider, layoutDoEmail } from '@shared/email'
import { origemDoHub } from '@shared/http/origemDoHub'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { EmailSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * `HUB_URL` é a origem da app Next do site (`origemDoHub`, que tira um `/dwhub` que venha no fim); o Hub mora
 * sob `/dwhub`. A rota `/dwhub/convite/[token]` (tela
 * 04) já existe e documenta o contrato `?email=&nome=`: sem eles a conta ainda nasce
 * normalmente, só o enroll de MFA não consegue abrir sessão sozinho depois — ver o
 * comentário no topo de `packages/site/app/dwhub/convite/[token]/page.tsx`.
 */
export function linkDoConvite(token: string, email: string, nome: string, papel: string): string {
	// o `papel` só diz à tela se pede CRECI, WhatsApp e CPF; quem recusa a falta deles é a API, no aceite
	const query = new URLSearchParams({ email, nome, papel })
	return `${origemDoHub()}/dwhub/convite/${token}?${query.toString()}`
}

export const VALIDO_ATE = new Intl.DateTimeFormat('pt-BR', {
	timeZone: 'America/Fortaleza',
	dateStyle: 'short',
	timeStyle: 'short',
})

/** O e-mail entrega o link direto, pronto para abrir. O mesmo link volta na resposta, para o Gerente
 * copiar quando o e-mail não sai. */
export function emailDoConvite(nome: string, link: string, expiraEm: Date): { html: string; texto: string } {
	return layoutDoEmail({
		titulo: 'Você foi convidado para o DW Hub',
		paragrafos: [
			`Olá, ${nome}.`,
			'Você foi convidado para a equipe do DW Hub. Use o link abaixo para criar sua senha e ativar a verificação em duas etapas.',
			`Válido até ${VALIDO_ATE.format(expiraEm)}.`,
		],
		acao: { texto: 'Aceitar o convite', url: link },
	})
}

/**
 * `PAPEIS_CONVIDAVEIS` e não `Papel`: `CLIENTE` não opera o Hub, e convidar alguém para ser
 * cliente criaria uma conta que passa pela autenticação e não tem tela nenhuma. O `FINANCEIRO` entra
 * desde a task 69, que deu a ele a fila do Hub (decisão 10 da supertask de 29/09).
 *
 * O Gerente informa só nome, e-mail e perfil (alterações de 06/10). CRECI, WhatsApp e CPF do corretor
 * são dele: ele os informa ao aceitar o convite, e a API os descarta se vierem aqui.
 */
export const ConvidarUsuarioInputSchema = z.object({
	nome: z.string().min(1).max(120),
	email: EmailSchema,
	papel: z.enum(PAPEIS_CONVIDAVEIS),
})

export const ConvidarUsuarioOutputSchema = z.object({
	id: z.string(),
	/** A única vez que o token existe fora do navegador de quem foi convidado. */
	token: z.string(),
	expiraEm: z.date(),
	/** O mesmo link do e-mail, para o Gerente copiar e mandar por outro canal (08/10). */
	link: z.string(),
	/** `false` quando o provedor recusou: o convite vale, e o link copiado é o caminho. */
	emailEnviado: z.boolean(),
})

/**
 * Abre a vaga na equipe. A conta de acesso não nasce aqui — nasce no aceite, para que
 * convite ignorado não deixe conta órfã ocupando o e-mail no reconvite.
 *
 * O link também volta na resposta, então falha no envio não deixa o Gerente sem saída: ele copia
 * o link e manda por outro canal.
 */
@injectable()
export class ConvidarUsuario extends Handler<
	typeof ConvidarUsuarioInputSchema,
	typeof ConvidarUsuarioOutputSchema
> {
	readonly name = 'convidar_usuario'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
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
			const existente = await this.usuarioRepository.findByEmail(input.email, transaction)
			if (existente) {
				// Desativado, a tela manda reativar em vez de dizer "já é da equipe" (anexo B, P2 do N6).
				throw new BaseError<ApplicationErrors>('EMAIL_JA_CADASTRADO', undefined, {
					ativo: String(existente.ativo),
				})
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

			// O token não entra: é credencial. O e-mail e o nome já estão no convite apontado: `dados` não
			// leva dado pessoal.
			await this.auditar(transaction, ctx, {
				entidade: 'convite',
				entidadeId: convite.id.value,
				clienteId: null,
				dados: { papel: input.papel },
			})

			return { convite, token }
		})

		/**
		 * Depois do commit: envio é efeito externo, e não deve fazer o convite já gravado desfazer
		 * transação. Falhando, a resposta segue com `emailEnviado: false` e o link para copiar: antes era
		 * 502, e com o Resend em modo de teste em produção o Gerente ficava sem link nenhum (08/10).
		 */
		const link = linkDoConvite(token, convite.email, convite.nome, convite.papel)
		const envio = await tryCatchAsync(() =>
			this.emailProvider.enviar({
				para: convite.email,
				assunto: 'Você foi convidado para o DW Hub',
				...emailDoConvite(convite.nome, link, convite.expiraEm),
			}),
		)
		if (envio.error) {
			console.error('[convidar_usuario] e-mail do convite não saiu', {
				conviteId: convite.id.value,
				// o erro do Resend pode citar o e-mail do convidado (task 49)
				erro: erroParaOLog(envio.error),
			})
		}

		return { id: convite.id.value, token, expiraEm: convite.expiraEm, link, emailEnviado: !envio.error }
	}
}
