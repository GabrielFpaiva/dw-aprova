// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import {
	ALVO_DO_PEDIDO,
	ehInteresseRepetido,
	MENSAGEM_SEM_ALVO,
	pedidoTemAlvo,
	resolverAlvo,
} from './alvoDoPedido'

export const RegistrarInteresseInputSchema = z
	.object({
		...ALVO_DO_PEDIDO,
		observacao: z.string().max(500).nullish(),
	})
	.refine(pedidoTemAlvo, MENSAGEM_SEM_ALVO)

export const RegistrarInteresseOutputSchema = z.object({
	id: z.string(),
})

/**
 * `Tenho interesse`, do app: o empreendimento e a preferência de andar (task 93, reunião de 08/10). O
 * empreendimento tem de estar publicado (`resolverAlvo`). O pedido de antes, com a unidade, segue a regra
 * de antes até a tela nova subir.
 */
@injectable()
export class RegistrarInteresse extends Handler<
	typeof RegistrarInteresseInputSchema,
	typeof RegistrarInteresseOutputSchema
> {
	readonly name = 'registrar_interesse'
	readonly auditoria = 'registra'
	/** Público no sentido de não exigir conta: o cliente não tem uma, tem o token curto. */
	override readonly publico = true
	readonly inputSchema = RegistrarInteresseInputSchema
	readonly outputSchema = RegistrarInteresseOutputSchema

	constructor(
		private readonly interesses: InteresseRepository,
		private readonly clientes: ClienteRepository,
		private readonly unidades: UnidadeRepository,
		private readonly empreendimentos: EmpreendimentoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		return this.withTransaction(ctx, async transaction => {
			const lido = await this.clientes.findById(ctx.clienteId as string, transaction)
			/**
			 * Sem corretor, o cliente pode estar ganhando um agora (`VerificarCodigo`, no cliente que nasce com o link de um corretor), e o interesse
			 * copiaria o `null` depois de a atribuição já ter levado os filhos: ficaria sem dono (review
			 * da #84). Relido com a linha travada, ele espera a atribuição ou é esperado por ela. Só nesse
			 * caso: com corretor, a trava do cliente antes da do corretor (trigger da 0038) cruzaria com a
			 * transferência de carteira, que trava na ordem inversa.
			 */
			const cliente =
				lido && !lido.corretorId
					? await this.clientes.findByIdCompartilhado(lido.id.value, transaction)
					: lido
			if (!cliente) {
				throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'cliente do token não existe' })
			}

			const alvo = await resolverAlvo(
				input,
				{ empreendimentos: this.empreendimentos, unidades: this.unidades },
				transaction,
			)

			const interesse = Interesse.criar({
				...alvo,
				clienteId: cliente.id.value,
				/** Copiado agora, e não relido depois: a fila diz quem atendeu, não quem atenderia hoje. */
				corretorId: cliente.corretorId?.value ?? null,
				observacao: input.observacao ?? null,
			})

			/**
			 * A consulta acima não decide corrida: dois toques no botão leem "não existe" antes
			 * de qualquer um gravar. Quem arbitra é o índice parcial, e a derrota dele é a mesma
			 * resposta de negócio — não um 500.
			 */
			try {
				await this.interesses.save(interesse, transaction)
			} catch (erro) {
				if (ehInteresseRepetido(erro)) throw new BaseError('INTERESSE_JA_REGISTRADO')
				throw erro
			}

			await this.auditar(transaction, ctx, {
				entidade: 'interesse',
				entidadeId: interesse.id.value,
				clienteId: interesse.clienteId.value,
				dados: { ...interesse.alvo, estado: interesse.estado },
			})

			return { id: interesse.id.value }
		})
	}
}
