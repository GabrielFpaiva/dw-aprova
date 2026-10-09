import { type Convite, hashDeToken, Usuario } from '@equipe/entities'
import type { ApplicationErrors, DomainErrors } from '@equipe/errors'
import { CreciSchema, DadosDoCorretor } from '@equipe/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ContasDeAcesso, PAPEIS_INTERNOS, Papel, type PapelInterno } from '@shared/auth'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { CPFSchema, TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * CRECI, WhatsApp e CPF são do corretor (alterações de 06/10): o Gerente convida só com nome e e-mail, e é
 * aqui que ele os informa. Opcionais no schema porque os outros perfis não os têm; no convite de
 * corretor que ainda não os guarda, a falta de um é `DADOS_DO_CORRETOR_OBRIGATORIOS`.
 *
 * O WhatsApp é de todo papel desde a task 92 (reunião de 08/10): sem ele, `WHATSAPP_OBRIGATORIO`.
 *
 * Doze caracteres, sem exigir símbolo nem maiúscula.
 *
 * Regra de composição empurra a pessoa para `Senha@123`, que é curta e previsível. O que
 * defende de verdade é comprimento — e o segundo fator, que a tela configura logo depois.
 */
export const AceitarConviteInputSchema = z.object({
	token: z.string().min(1),
	// o bcrypt do Auth conta bytes e para em 72; o `max` do Zod conta unidades UTF-16 (task 40)
	senha: z
		.string()
		.min(12)
		.max(72)
		.refine(senha => new TextEncoder().encode(senha).length <= 72, 'A senha passa de 72 bytes'),
	creci: CreciSchema.optional(),
	whatsapp: TelefoneSchema.optional(),
	cpf: CPFSchema.optional(),
})

export const AceitarConviteOutputSchema = z.object({
	usuarioId: z.string(),
	papel: z.enum(PAPEIS_INTERNOS),
})

/**
 * Fecha o convite e faz nascer a pessoa: conta no Auth, linha em `usuario` e token
 * invalidado, tudo de uma vez.
 *
 * **Público de propósito.** Quem aceita ainda não tem conta — exigir sessão aqui seria
 * exigir a conta que este usecase é encarregado de criar. O que autoriza é o token do
 * convite, que só quem recebeu o e-mail tem.
 *
 * O 2FA não é feito aqui: o enroll de MFA do Supabase acontece no cliente, com a sessão da
 * própria pessoa, depois do primeiro login.
 *
 * **Janela conhecida:** a conta no Auth é criada antes do `COMMIT`, porque `usuario.id`
 * referencia `auth.users(id)` e a linha não entra sem ela. Se o commit falhar depois disso,
 * fica uma conta sem perfil — que não autentica em lugar nenhum, porque `buscarPerfilNoBanco`
 * devolve nulo e o `Handler` recusa. O convite continua pendente, mas retentá-lo responde
 * `EMAIL_JA_CADASTRADO` e o administrador precisa apagar a conta órfã no painel do Supabase.
 * Fechar isso exigiria transação distribuída entre o Postgres e o Auth, que não existe; a
 * mitigação é a chamada externa ser a última coisa antes do commit.
 */
@injectable()
export class AceitarConvite extends Handler<
	typeof AceitarConviteInputSchema,
	typeof AceitarConviteOutputSchema
> {
	readonly name = 'aceitar_convite'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = AceitarConviteInputSchema
	readonly outputSchema = AceitarConviteOutputSchema

	constructor(
		private readonly conviteRepository: ConviteRepository,
		private readonly usuarioRepository: UsuarioRepository,
		private readonly contasDeAcesso: ContasDeAcesso,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/** Travando: o reenvio troca o hash desta linha, e o link antigo não pode passar durante ele. */
			const convite = await this.conviteRepository.findByTokenHashParaAtualizar(
				hashDeToken(input.token),
				transaction,
			)
			if (!convite) {
				throw new BaseError<ApplicationErrors>('CONVITE_NAO_ENCONTRADO')
			}

			/** Levanta `CONVITE_JA_UTILIZADO` ou `CONVITE_EXPIRADO` antes de qualquer efeito. */
			convite.aceitar()

			if (await this.usuarioRepository.findByEmail(convite.email, transaction)) {
				throw new BaseError<ApplicationErrors>('EMAIL_JA_CADASTRADO')
			}

			/**
			 * Antes de criar a conta no Auth: a falta de um dado não pode deixar conta sem perfil. Vale o que o
			 * corretor informou; o convite que já traz os dados (de antes da mudança de 06/10) os usa só se ele
			 * não informou nada. Os outros perfis não os guardam.
			 */
			const dadosDoCorretor = this.dadosDoCorretorDe(convite, input)
			// o que a pessoa digitou vem antes do guardado no convite (review da #221: o link antigo de corretor,
			// sem `papel`, manda só o WhatsApp); sem ele, o dos dados do corretor (task 92)
			const whatsapp = input.whatsapp ?? dadosDoCorretor?.whatsapp
			if (!whatsapp) {
				throw new BaseError<DomainErrors>('WHATSAPP_OBRIGATORIO')
			}

			const contaId = await this.contasDeAcesso.criar({
				email: convite.email,
				senha: input.senha,
				papel: convite.papel,
			})

			const usuario = Usuario.create({
				id: contaId,
				nome: convite.nome,
				email: convite.email,
				papel: convite.papel,
				dadosDoCorretor,
				whatsapp,
			})

			/**
			 * Colisão no código do corretor sobe como violação de unicidade e derruba a
			 * transação inteira, sem retentativa aqui. São 30⁶ combinações contra dezenas de
			 * corretores: o evento é raro a ponto de não pagar o savepoint que uma retentativa
			 * dentro da transação exigiria. E o desfecho já é correto — o convite volta a ficar
			 * pendente e a segunda tentativa sorteia outro código.
			 */
			const inserido = await tryCatchAsync(() => this.usuarioRepository.insert(usuario, transaction))
			if (inserido.error) {
				/**
				 * Dois aceites do mesmo endereço por caminhos diferentes: a checagem acima leu
				 * "não existe" nas duas transações. O unique do banco arbitra, e a derrota vira
				 * a mesma resposta de negócio — sem isto, 500 numa resposta que é esperada.
				 */
				if (ehViolacaoDeUnicidade(inserido.error, CONSTRAINT.USUARIO_EMAIL_UNICO)) {
					throw new BaseError<ApplicationErrors>('EMAIL_JA_CADASTRADO')
				}
				throw inserido.error
			}
			await this.conviteRepository.save(convite, transaction)

			/** `Usuario.papel` é `Papel`; quem recusa um papel não-interno aqui é o parse da saída. */
			// Sem sessão: quem aceita é a pessoa que acaba de nascer aqui. Senha e token não entram.
			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: usuario.id.value,
				clienteId: null,
				dados: { papel: usuario.papel },
				autorUsuarioId: usuario.id.value,
			})

			return { usuarioId: usuario.id.value, papel: usuario.papel as PapelInterno }
		})
	}

	private dadosDoCorretorDe(
		convite: Convite,
		{ creci, whatsapp, cpf }: this['input'],
	): DadosDoCorretor | null {
		if (convite.papel !== Papel.CORRETOR) return null
		/**
		 * O que o corretor digitou vem antes do guardado: o reenvio de um convite de antes leva `papel` no
		 * link, a tela pede os três, e descartá-los manteria o dado que ele quis corrigir (review da #204).
		 */
		if (creci && whatsapp && cpf) return new DadosDoCorretor({ creci, whatsapp, cpf })
		if (convite.dadosDoCorretor) return convite.dadosDoCorretor
		throw new BaseError<DomainErrors>('DADOS_DO_CORRETOR_OBRIGATORIOS')
	}
}
