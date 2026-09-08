import { Cliente } from '@cliente/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { CPFSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IdentificarClienteInputSchema = z.object({
	cpf: CPFSchema,
	/** Código permanente do corretor, quando o cliente chegou por um link atribuído. */
	codigoCorretor: z.string().min(1).max(16).optional(),
})

export const IdentificarClienteOutputSchema = z.object({
	clienteId: z.string(),
})

/**
 * CPF entra, cliente sai — acha ou cria.
 *
 * É o passo que faltava para `IniciarJornada` receber um `clienteId` que alguém gerou. Fica
 * separado dele de propósito: juntar as duas chamadas numa só mudaria o contrato do agregado
 * `jornada`, e essa é decisão de quem construir o app.
 *
 * Quando o CPF já tem cliente, devolve o existente sem alterar nada — inclusive o código do
 * corretor é ignorado se a pessoa já tem carteira, porque trocar o dono de um cliente é
 * redistribuição, ação de administrador, e não efeito colateral de abrir o app.
 */
@injectable()
export class IdentificarCliente extends Handler<
	typeof IdentificarClienteInputSchema,
	typeof IdentificarClienteOutputSchema
> {
	readonly name = 'identificar_cliente'
	/** Roda antes de existir conta: o cliente só informa o CPF no app. */
	override readonly publico = true
	readonly inputSchema = IdentificarClienteInputSchema
	readonly outputSchema = IdentificarClienteOutputSchema

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const existente = await this.clienteRepository.findByCpf(input.cpf, transaction)

			if (existente) {
				return { clienteId: existente.id.value }
			}

			/**
			 * `codigoCorretor` ainda não vira corretor: resolver o código para um `usuario`
			 * é da task de equipe. O campo é aceito para o contrato do app não mudar depois,
			 * e é aqui que a resolução entra quando `Usuario` existir.
			 */
			/**
			 * `insertOrFind` porque entre a procura acima e a inserção cabe outra chamada:
			 * toque duplo no botão, retentativa do app. As duas veriam `null`, as duas
			 * inseririam, e a que perdesse a corrida devolveria 500 na primeira tela.
			 */
			const cliente = Cliente.create({ cpf: input.cpf })
			const persistido = await this.clienteRepository.insertOrFind(cliente, transaction)

			return { clienteId: persistido.id.value }
		})
	}
}
