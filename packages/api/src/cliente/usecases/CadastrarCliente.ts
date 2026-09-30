import { Cliente } from '@cliente/entities'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
import { erroDoCpfRepetido, MAIOR_RENDA_EM_CENTAVOS, RendaDeclarada } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EscolherCorretor } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CPFSchema, EmailSchema, TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CadastrarClienteInputSchema = z.object({
	nome: z.string().trim().min(2).max(120),
	cpf: CPFSchema,
	/** Os cinco campos são obrigatórios na tela A14 ("Todos os campos são obrigatórios"). */
	telefone: TelefoneSchema,
	email: EmailSchema,
	/**
	 * A autorização da consulta de crédito, que a A14 pedia até a task 58. O Serasa saiu do fluxo e o
	 * cadastro não consulta: o campo é aceito (o site de antes o manda) e ignorado.
	 */
	consentimento: z.literal(true).optional(),
	/**
	 * A renda declarada, opcional (spec 2026-09-28-documentos-em-duas-levas): o corretor pode cadastrar
	 * antes de saber, e declara depois (`DeclararRenda`). A sinalização da primeira leva cobra.
	 */
	renda: z
		.object({
			tipo: z.enum(TipoRenda),
			valorMensalCentavos: z.number().int().positive().max(MAIOR_RENDA_EM_CENTAVOS).optional(),
		})
		.optional(),
	/**
	 * O estado civil declarado (task 57), no lugar da certidão, que virou opcional. A A14 manda e
	 * exige; opcional aqui para o site de antes da task 57 seguir cadastrando. Fica no cliente e não
	 * vai para a auditoria, como a renda.
	 */
	estadoCivil: z.enum(EstadoCivil).optional(),
})

const rendaDo = (renda: { tipo: TipoRenda; valorMensalCentavos?: number }) =>
	RendaDeclarada.criar({ tipo: renda.tipo, valorMensalCentavos: renda.valorMensalCentavos ?? null })

export const CadastrarClienteOutputSchema = z.object({
	clienteId: z.string(),
	/**
	 * Sempre `null` desde a task 58: o cadastro não consulta o crédito, e o cliente nasce sem jornada
	 * e sem lead. Os dois ficam no contrato porque o site de antes os lê (`null` era o "sem bureau").
	 */
	resultado: z.null(),
	leadId: z.null(),
})

/**
 * O cadastro manual do Hub (tela 17 do mapa, botão `Novo cliente`): nome, CPF, telefone, e-mail e,
 * desde a task 57, o estado civil.
 * O corretor responsável não é um campo do pedido (spec hub-sem-admin): quando o corretor cadastra,
 * é ele; quando o Gerente cadastra (revisão de 28/09), é o `EscolherCorretor`, o de menos clientes em
 * atendimento — a mesma distribuição do cliente do app. Sem corretor ativo, o Gerente é recusado.
 *
 * Não é o `IdentificarCliente`. Aquele é a porta do app — público, só CPF, devolve o cliente que já
 * existe sem erro (resposta diferente diria de fora quem é cliente) e emite o token da jornada. Aqui
 * quem cadastra é alguém da equipe: CPF repetido **é** erro, e nenhum token do app sai para o Hub.
 * O erro tem o alcance de quem cadastra (`cpfJaCadastrado`): da carteira dele, `CLIENTE_JA_CADASTRADO`
 * com o id, e a tela abre o cliente (A14.1); de outra, `CLIENTE_FORA_DA_CARTEIRA`, sem dado nenhum.
 *
 * O CPF repetido é decidido pelo `insertOrFind`, na mesma operação que insere: dois cadastros
 * simultâneos do mesmo CPF não passam os dois pela consulta e caem na unicidade do banco.
 *
 * **Sem consulta de crédito** (task 58, decisão 2 da supertask de 29/09: o Serasa sai do fluxo). O
 * cadastro é o de antes da consulta existir, com ou sem bureau configurado: cliente `HUB` sem jornada
 * e sem consulta, `resultado: null`. O corretor segue pelo "Abrir lead" manual (`AbrirLead`).
 */
@injectable()
export class CadastrarCliente extends Handler<
	typeof CadastrarClienteInputSchema,
	typeof CadastrarClienteOutputSchema
> {
	readonly name = 'cadastrar_cliente'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = CadastrarClienteInputSchema
	readonly outputSchema = CadastrarClienteOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly escolherCorretor: EscolherCorretor,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const existente = await this.clientes.findByCpf(input.cpf)
		if (existente) throw this.cpfJaCadastrado(existente, ctx)

		return this.withTransaction(ctx, async tx => {
			const corretorId = await this.corretorResponsavel(ctx, tx)
			const novo = Cliente.create({ cpf: input.cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })
			if (input.renda) novo.declararRenda(rendaDo(input.renda))
			if (input.estadoCivil) novo.declararEstadoCivil(input.estadoCivil)

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) throw this.cpfJaCadastrado(gravado, ctx)

			// Sem CPF, nome, telefone nem e-mail: o cliente já está em `cliente_id`.
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: novo.id.value,
				clienteId: novo.id.value,
				dados: { corretorId },
			})
			return { clienteId: novo.id.value, resultado: null, leadId: null }
		})
	}

	/** O CPF repetido, com o alcance de quem cadastra: a regra é a do `erroDoCpfRepetido`. */
	private cpfJaCadastrado(existente: Cliente, ctx: ExecutionContext): BaseError<ApplicationErrors> {
		return erroDoCpfRepetido(existente, ctx.usuario as AuthenticatedUser)
	}

	/**
	 * O corretor cadastra na própria carteira. O Gerente não tem carteira: o cliente vai para quem o
	 * `EscolherCorretor` sortear, dentro da transação do cadastro, que trava o escolhido contra uma
	 * saída simultânea.
	 */
	private async corretorResponsavel(ctx: ExecutionContext, tx: Transaction): Promise<string> {
		if (ctx.usuario!.papel === Papel.CORRETOR) return ctx.usuario!.id
		const { corretorId } = await this.escolherCorretor.execute({}, { ...ctx, tx })
		if (!corretorId) throw new BaseError<ApplicationErrors>('SEM_CORRETOR_ATIVO')
		return corretorId
	}
}
