import { Cliente } from '@cliente/entities'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
import { erroDoCpfRepetido, MAIOR_RENDA_EM_CENTAVOS, RendaDeclarada } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CPFSchema, EmailSchema, TelefoneSchema } from '@shared/objects'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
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
	/**
	 * "É o seu primeiro imóvel?" (task 84, reunião de 08/10): obrigatório, e quem exige é a API. Só fica
	 * registrado no cliente e aparece nas telas; não muda regra nenhuma. Não vai para a auditoria.
	 */
	primeiroImovel: z.boolean(),
})

const rendaDo = (renda: { tipo: TipoRenda; valorMensalCentavos?: number }) =>
	RendaDeclarada.criar({ tipo: renda.tipo, valorMensalCentavos: renda.valorMensalCentavos ?? null })

export const CadastrarClienteOutputSchema = z.object({
	clienteId: z.string(),
	/**
	 * Sempre `null` desde a task 58: o cadastro não consulta o crédito, e o cliente nasce sem jornada.
	 * Fica no contrato porque o site de antes o lê (`null` era o "sem bureau").
	 */
	resultado: z.null(),
	/**
	 * O lead que o cadastro abriu (task 60: todo cliente entra por um lead). Era sempre `null` entre as
	 * tasks 58 e 60; o site lê o `resultado: null` e abre o cliente, sem olhar este campo.
	 */
	leadId: z.string(),
})

/**
 * O cadastro manual do Hub (tela 17 do mapa, botão `Novo cliente`): nome, CPF, telefone, e-mail, o
 * estado civil (task 57) e, desde a task 84, se é o primeiro imóvel.
 * O corretor responsável não é um campo do pedido (spec hub-sem-admin): quando o corretor cadastra,
 * é ele; quando o Gerente cadastra (revisão de 28/09), o cliente fica **sem corretor**, com o lead na
 * fila do Gerente, até a atribuição (task 63). Até a task 60 ia para o de menos clientes em atendimento
 * (`EscolherCorretor`), e sem corretor ativo o Gerente era recusado; a distribuição automática acabou.
 *
 * **O lead nasce junto** (task 60: o lead é a porta de entrada de todo cliente), na mesma transação,
 * com quem cadastrou como corretor de origem quando é corretor.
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
 * e sem consulta, `resultado: null`.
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
		private readonly leads: LeadRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const existente = await this.clientes.findByCpf(input.cpf)
		if (existente) throw this.cpfJaCadastrado(existente, ctx)

		return this.withTransaction(ctx, async tx => {
			const corretorId = ctx.usuario!.papel === Papel.CORRETOR ? ctx.usuario!.id : null
			const novo = Cliente.create({ cpf: input.cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })
			if (input.renda) novo.declararRenda(rendaDo(input.renda))
			if (input.estadoCivil) novo.declararEstadoCivil(input.estadoCivil)
			novo.declararPrimeiroImovel(input.primeiroImovel)

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) throw this.cpfJaCadastrado(gravado, ctx)

			// Cliente recém-criado nesta transação: ninguém mais pode ter aberto o lead dele.
			const lead = Lead.create({ clienteId: novo.id.value, corretorOrigemId: corretorId })
			await this.leads.save(lead, tx)

			// Sem CPF, nome, telefone nem e-mail: o cliente já está em `cliente_id`.
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: novo.id.value,
				clienteId: novo.id.value,
				dados: { corretorId, leadId: lead.id.value },
			})
			return { clienteId: novo.id.value, resultado: null, leadId: lead.id.value }
		})
	}

	/** O CPF repetido, com o alcance de quem cadastra: a regra é a do `erroDoCpfRepetido`. */
	private cpfJaCadastrado(existente: Cliente, ctx: ExecutionContext): BaseError<ApplicationErrors> {
		return erroDoCpfRepetido(existente, ctx.usuario as AuthenticatedUser)
	}
}
