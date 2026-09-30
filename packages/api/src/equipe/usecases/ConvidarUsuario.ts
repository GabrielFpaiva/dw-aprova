import { Convite } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
import { CreciSchema, DadosDoCorretor } from '@equipe/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_CONVIDAVEIS, Papel } from '@shared/auth'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { CPFSchema, EmailSchema, TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * `HUB_URL` é a mesma app Next do site, sob `/dwhub`. A rota `/dwhub/convite/[token]` (tela
 * 04) já existe e documenta o contrato `?email=&nome=`: sem eles a conta ainda nasce
 * normalmente, só o enroll de MFA não consegue abrir sessão sozinho depois — ver o
 * comentário no topo de `packages/site/app/dwhub/convite/[token]/page.tsx`.
 */
function linkDoConvite(token: string, email: string, nome: string): string {
	const base = process.env.HUB_URL ?? 'http://localhost:3000'
	const query = new URLSearchParams({ email, nome })
	return `${base}/dwhub/convite/${token}?${query.toString()}`
}

/** O e-mail entrega o que hoje só existia na resposta da API — o administrador copiava e
 * repassava; agora o convidado recebe o link direto, pronto para abrir. */
export function corpoDoConvite(nome: string, token: string, email: string, expiraEm: Date): string {
	const link = linkDoConvite(token, email, nome)
	return `<p>Olá, ${nome}.</p>
<p>Você foi convidado para a equipe do DW Hub. Clique no link abaixo para criar sua senha e ativar a verificação em duas etapas:</p>
<p><a href="${link}">${link}</a></p>
<p>Válido até ${expiraEm.toLocaleString('pt-BR')}.</p>`
}

/**
 * `PAPEIS_CONVIDAVEIS` e não `Papel`: `CLIENTE` não opera o Hub, e convidar alguém para ser
 * cliente criaria uma conta que passa pela autenticação e não tem tela nenhuma. O `FINANCEIRO` entra
 * desde a task 69, que deu a ele a fila do Hub (decisão 10 da supertask de 29/09).
 *
 * CRECI, WhatsApp e CPF são opcionais aqui e obrigatórios no convite de corretor (task 64): a
 * falta de um deles é `DADOS_DO_CORRETOR_OBRIGATORIOS`, do `Convite.create`, e não um
 * `ENTRADA_INVALIDA` sem dizer qual. Nos outros papéis a API os descarta.
 */
export const ConvidarUsuarioInputSchema = z.object({
	nome: z.string().min(1).max(120),
	email: EmailSchema,
	papel: z.enum(PAPEIS_CONVIDAVEIS),
	creci: CreciSchema.optional(),
	whatsapp: TelefoneSchema.optional(),
	cpf: CPFSchema.optional(),
})

/** Os três ou nada: o que falta o `Convite.create` recusa, se o papel pedir. */
const dadosDoCorretorDa = ({ creci, whatsapp, cpf }: z.infer<typeof ConvidarUsuarioInputSchema>) =>
	creci && whatsapp && cpf ? new DadosDoCorretor({ creci, whatsapp, cpf }) : null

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
				dadosDoCorretor: dadosDoCorretorDa(input),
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

			// O token não entra: é credencial. O e-mail e o nome já estão no convite apontado, e o
			// CPF, o CRECI e o WhatsApp também: `dados` não leva dado pessoal.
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
		 * transação. Falhando, a recusa diz que o convite existe e o e-mail não saiu: um 500 genérico
		 * levava o Gerente a convidar de novo e esbarrar em `EMAIL_JA_CONVIDADO` (anexo B, P2 do N6).
		 */
		const envio = await tryCatchAsync(() =>
			this.emailProvider.enviar({
				para: convite.email,
				assunto: 'Você foi convidado para o DW Hub',
				html: corpoDoConvite(convite.nome, token, convite.email, convite.expiraEm),
			}),
		)
		if (envio.error) {
			throw new BaseError<ApplicationErrors>('EMAIL_DO_CONVITE_FALHOU', {
				conviteId: convite.id.value,
				erro: String(envio.error),
			})
		}

		return { id: convite.id.value, token, expiraEm: convite.expiraEm }
	}
}
