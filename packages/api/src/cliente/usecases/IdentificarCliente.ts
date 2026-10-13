import { Cliente } from '@cliente/entities'
import type { ApplicationErrors } from '@cliente/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LimiteDeIdentificacao } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CorretorDoLink } from '@equipe/usecases'
import { Lead } from '@lead/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { emitirTokenDeCliente } from '@shared/auth'
import { CPFSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IdentificarClienteInputSchema = z.object({
	cpf: CPFSchema,
	/** Código permanente do corretor, quando o cliente chegou por um link atribuído. */
	codigoCorretor: z.string().min(1).max(16).optional(),
})

export const IdentificarClienteOutputSchema = z.object({
	clienteId: z.string(),
	/**
	 * O que o app manda em `Authorization: Bearer` no resto da jornada. Sem ele, `clienteId`
	 * sozinho seria a chave da jornada de qualquer um que soubesse um CPF.
	 */
	token: z.string(),
	expiraEm: z.date(),
})

/**
 * CPF entra, cliente sai — acha ou cria.
 *
 * É o passo que faltava para `IniciarJornada` receber um `clienteId` que alguém gerou. Fica
 * separado dele de propósito: juntar as duas chamadas numa só mudaria o contrato do agregado
 * `jornada`, e essa é decisão de quem construir o app.
 *
 * **O cliente novo ganha o lead** (task 60: o lead é a porta de entrada de todo cliente), na mesma
 * transação, com o corretor do link como corretor de origem. É por ele que o cliente do app aparece
 * na fila do Gerente.
 *
 * **O corretor** é o do link, se o código é de um corretor ativo (`CorretorDoLink`). Sem link, o
 * cliente fica sem corretor até o Gerente atribuir (task 63): a distribuição automática pelo de menos
 * clientes (o `EscolherCorretor`, fase 2C) acabou na task 60. O cliente antigo sem corretor ganha o do
 * link, se voltar por um. Quem já tem corretor fica com ele — o código do link é ignorado —, porque
 * trocar o dono de um cliente é transferência de carteira, ação do Gerente, e não efeito colateral de
 * abrir o app.
 *
 * É também a única porta que emite o token do app. Achar e criar devolvem o mesmo formato de
 * propósito: resposta diferente para CPF conhecido diria de fora quem já é cliente.
 *
 * **O atrito** (task 52, camada 2, `LimiteDeIdentificacao`): no máximo 5 identificações por CPF por hora, e
 * um teto de clientes novos pelo app por hora, com alarme no log. Os dois respondem
 * `IDENTIFICACAO_EM_EXCESSO` (429): o por CPF antes de tocar o banco, o teto só na hora de criar, e quem já
 * é cliente segue entrando.
 */
@injectable()
export class IdentificarCliente extends Handler<
	typeof IdentificarClienteInputSchema,
	typeof IdentificarClienteOutputSchema
> {
	readonly name = 'identificar_cliente'
	readonly auditoria = 'registra'
	/** Roda antes de existir conta: o cliente só informa o CPF no app. */
	override readonly publico = true
	readonly inputSchema = IdentificarClienteInputSchema
	readonly outputSchema = IdentificarClienteOutputSchema

	constructor(
		private readonly clienteRepository: ClienteRepository,
		private readonly corretorDoLink: CorretorDoLink,
		private readonly leads: LeadRepository,
		private readonly limite: LimiteDeIdentificacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (this.limite.tentativa(input.cpf) === 'excesso')
			throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
		return this.withTransaction(ctx, async transaction => {
			const existente = await this.clienteRepository.findByCpf(input.cpf, transaction)

			if (existente) {
				const escolhido = existente.corretorId
					? null
					: await this.corretor(input.codigoCorretor, ctx, transaction)
				/** Só grava — e só audita — se ninguém deu corretor a este cliente nesse meio-tempo. */
				const corretorId =
					escolhido &&
					(await this.clienteRepository.atribuirCorretorSeVazio(existente.id.value, escolhido, transaction))
						? escolhido
						: null
				await this.auditar(transaction, ctx, {
					entidade: 'cliente',
					entidadeId: existente.id.value,
					clienteId: existente.id.value,
					dados: { novo: false, ...(corretorId ? { corretorId } : {}) },
				})
				return this.comToken(existente.id.value)
			}

			// o teto conta só quem seria criado agora: identificar quem já é cliente não para
			if (this.limite.clienteNovo() === 'excesso')
				throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
			const corretorId = await this.corretor(input.codigoCorretor, ctx, transaction)
			/**
			 * `insertOrFind` porque entre a procura acima e a inserção cabe outra chamada:
			 * toque duplo no botão, retentativa do app. As duas veriam `null`, as duas
			 * inseririam, e a que perdesse a corrida devolveria 500 na primeira tela.
			 */
			const cliente = Cliente.create({ cpf: input.cpf, corretorId })
			const persistido = await this.clienteRepository.insertOrFind(cliente, transaction)

			// Na corrida, `persistido` é o cliente que a outra chamada criou: para esta, não é novo.
			const novo = persistido.id.value === cliente.id.value
			/**
			 * Só o cliente novo ganha lead, e o `insertOrFind` (um lead por cliente, pelo índice) é a rede
			 * de quem chegasse aqui com o mesmo cliente: nunca dois leads.
			 */
			const lead = novo
				? await this.leads.insertOrFind(
						Lead.create({ clienteId: cliente.id.value, corretorOrigemId: corretorId }),
						transaction,
					)
				: null
			await this.auditar(transaction, ctx, {
				entidade: 'cliente',
				entidadeId: persistido.id.value,
				clienteId: persistido.id.value,
				dados: {
					novo,
					...(corretorId && novo ? { corretorId } : {}),
					...(lead ? { leadId: lead.id.value } : {}),
				},
			})
			return this.comToken(persistido.id.value)
		})
	}

	/** Nulo sem link válido: o cliente espera o Gerente (task 60). */
	private async corretor(
		codigoCorretor: string | undefined,
		ctx: ExecutionContext,
		transaction: Transaction,
	): Promise<string | null> {
		const { corretorId } = await this.corretorDoLink.execute({ codigoCorretor }, { ...ctx, tx: transaction })
		return corretorId
	}

	private async comToken(clienteId: string): Promise<this['output']> {
		const { token, expiraEm } = await emitirTokenDeCliente(clienteId)
		return { clienteId, token, expiraEm }
	}
}
