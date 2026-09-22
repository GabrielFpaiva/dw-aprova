import { Cliente } from '@cliente/entities'
import type { ApplicationErrors } from '@cliente/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth/Papel'
import { CPFSchema, EmailSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** Só dígitos, com DDD: 10 (fixo) ou 11 (celular). A máscara da tela não chega ao banco. */
const TelefoneSchema = z
	.string()
	.transform(valor => valor.replace(/\D/g, ''))
	.pipe(z.string().min(10).max(11))

export const CadastrarClienteInputSchema = z.object({
	nome: z.string().trim().min(2).max(120),
	cpf: CPFSchema,
	/** Os cinco campos são obrigatórios na tela A14 ("Todos os campos são obrigatórios"). */
	telefone: TelefoneSchema,
	email: EmailSchema,
	/** Obrigatório para o administrador; o corretor, se não mandar, cadastra na própria carteira. */
	corretorId: z.uuid().optional(),
})

export const CadastrarClienteOutputSchema = z.object({ clienteId: z.string() })

/**
 * O cadastro manual do Hub (tela 17 do mapa, botão `Novo cliente`): nome, CPF, telefone, e-mail e
 * corretor responsável.
 *
 * Não é o `IdentificarCliente`. Aquele é a porta do app — público, só CPF, devolve o cliente que já
 * existe sem erro (resposta diferente diria de fora quem é cliente) e emite o token da jornada. Aqui
 * quem cadastra é alguém da equipe: CPF repetido **é** erro (`CLIENTE_JA_CADASTRADO`, o estado
 * "CPF já cadastrado" da tela), e nenhum token do app sai para o Hub.
 *
 * O CPF repetido é decidido pelo `insertOrFind`, na mesma operação que insere: dois cadastros
 * simultâneos do mesmo CPF não passam os dois pela consulta e caem na unicidade do banco.
 *
 * ## A consulta de crédito entra aqui (task 86e3cu3de)
 *
 * A spec `2026-09-22-consulta-de-credito-design.md` põe este usecase como a porta do Hub: depois de
 * gravar o cliente, ele inicia a jornada, consulta o Serasa e aplica o resultado. O ponto de entrada
 * está marcado no `handle`, e o que muda em volta é:
 *
 * - **entrada:** mais um campo, a confirmação de consentimento do titular (base legal presencial);
 * - **saída:** além do `clienteId`, o resultado (`LIBERADO` · `BLOQUEADO` · `FALHOU`) e o `leadId`
 *   quando bloqueou — é o que a tela precisa para separar os desfechos (task 86e3cugk4);
 * - **transação:** tudo na mesma; falha de bureau vira linha `FALHOU`, nunca exceção, para o
 *   cadastro não se perder;
 * - **lead:** deixa de ser um botão na tela e passa a nascer do bloqueio, com o corretor do
 *   formulário como dono.
 */
@injectable()
export class CadastrarCliente extends Handler<
	typeof CadastrarClienteInputSchema,
	typeof CadastrarClienteOutputSchema
> {
	readonly name = 'cadastrar_cliente'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR] as const
	readonly inputSchema = CadastrarClienteInputSchema
	readonly outputSchema = CadastrarClienteOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly usuarios: UsuarioRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const corretorId = this.corretorResponsavel(input.corretorId, ctx)

		return this.withTransaction(ctx, async tx => {
			const responsavel = await this.usuarios.findById(corretorId, tx)
			if (!responsavel || !responsavel.ativo || responsavel.papel !== Papel.CORRETOR) {
				throw new BaseError<ApplicationErrors>('CORRETOR_INVALIDO')
			}

			const novo = Cliente.create({ cpf: input.cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) {
				throw new BaseError<ApplicationErrors>('CLIENTE_JA_CADASTRADO')
			}

			/**
			 * ⬇ A consulta de crédito entra **aqui**, com o cliente já gravado e dentro da mesma
			 * transação (task 86e3cu3de):
			 *
			 * ```ts
			 * await this.iniciarJornada.execute({ clienteId: novo.id.value }, { ...ctx, tx })
			 * const resultado = await this.consultarCredito.execute(
			 *   { cpf: input.cpf, clienteId: novo.id.value, consentimento: input.consentimento },
			 *   { ...ctx, tx },
			 * )
			 * await this.aplicarResultado.execute(
			 *   { clienteId: novo.id.value, resultado, corretorId },
			 *   { ...ctx, tx },
			 * )
			 * ```
			 *
			 * Antes do `auditar`: o evento do cadastro é o desta ação, e os da jornada e do lead saem
			 * dos usecases deles, cada um com o seu.
			 */

			// Sem CPF, nome, telefone nem e-mail: o cliente já está em `cliente_id`.
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: novo.id.value,
				clienteId: novo.id.value,
				dados: { corretorId },
			})
			return { clienteId: novo.id.value }
		})
	}

	/**
	 * O corretor só cadastra na própria carteira — trocar o dono de um cliente é redistribuição, ação
	 * de administrador. O administrador escolhe qualquer corretor ativo, e precisa escolher.
	 */
	private corretorResponsavel(pedido: string | undefined, ctx: ExecutionContext): string {
		const quem = ctx.usuario!
		if (quem.papel === Papel.CORRETOR) {
			if (pedido && pedido !== quem.id) throw new BaseError<ApplicationErrors>('CORRETOR_DE_OUTRA_CARTEIRA')
			return quem.id
		}
		if (!pedido) throw new BaseError<ApplicationErrors>('CORRETOR_INVALIDO')
		return pedido
	}
}
