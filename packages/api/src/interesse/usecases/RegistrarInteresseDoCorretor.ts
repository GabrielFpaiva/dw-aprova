import type { ApplicationErrors as ClienteErrors } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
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

export const RegistrarInteresseDoCorretorInputSchema = z
	.object({
		clienteId: z.uuid(),
		...ALVO_DO_PEDIDO,
		observacao: z.string().max(500).nullish(),
	})
	.refine(pedidoTemAlvo, MENSAGEM_SEM_ALVO)

export const RegistrarInteresseDoCorretorOutputSchema = z.object({
	id: z.string(),
})

/**
 * O `Tenho interesse` feito pelo corretor, no Hub (lacuna 3 da spec, fechada em 28/09). O cliente
 * cadastrado no Hub não tem o app aberto, e sem interesse não há negociação.
 *
 * Mesmas regras do `RegistrarInteresse` do app: o empreendimento e a preferência de andar (task 93), o
 * empreendimento publicado (pré-lançamento não se negocia; decisões da supertask de 29/09, item 3), e o
 * índice parcial arbitra o interesse repetido. O que muda é quem fala pelo cliente: o corretor,
 * só na própria carteira. Cliente de outra carteira responde como inexistente.
 */
@injectable()
export class RegistrarInteresseDoCorretor extends Handler<
	typeof RegistrarInteresseDoCorretorInputSchema,
	typeof RegistrarInteresseDoCorretorOutputSchema
> {
	readonly name = 'registrar_interesse_do_corretor'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = RegistrarInteresseDoCorretorInputSchema
	readonly outputSchema = RegistrarInteresseDoCorretorOutputSchema

	constructor(
		private readonly interesses: InteresseRepository,
		private readonly clientes: ClienteRepository,
		private readonly unidades: UnidadeRepository,
		private readonly empreendimentos: EmpreendimentoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const cliente = await this.clientes.findById(input.clienteId, transaction)
			if (
				!cliente ||
				!alcanca(escopoDe(ctx.usuario as AuthenticatedUser), cliente.corretorId?.value ?? null)
			) {
				throw new BaseError<ClienteErrors>('CLIENTE_NAO_ENCONTRADO', { id: input.clienteId })
			}

			const alvo = await resolverAlvo(
				input,
				{ empreendimentos: this.empreendimentos, unidades: this.unidades },
				transaction,
			)

			/**
			 * O cliente já tem interesse vivo neste prédio (task 93): o corretor escolheu outro andar na B10. O
			 * índice parcial recusaria um segundo, e a tela tomava a recusa por sucesso, perdendo o andar novo
			 * (review da #225). O vivo troca de preferência e volta como o registrado.
			 */
			if (alvo.preferenciaAndar !== undefined) {
				const vivoLido = (await this.interesses.findVivosDoCliente(cliente.id.value, transaction)).find(
					i => i.unidadeId === null && i.empreendimentoId?.value === alvo.empreendimentoId,
				)
				const vivo = vivoLido ? await this.interesses.findByIdTravado(vivoLido.id.value, transaction) : null
				if (vivo?.estaVivo) {
					if (vivo.preferenciaAndar !== alvo.preferenciaAndar) {
						vivo.preferir(alvo.preferenciaAndar)
						await this.interesses.save(vivo, transaction)
						await this.auditar(transaction, ctx, {
							entidade: 'interesse',
							entidadeId: vivo.id.value,
							clienteId: vivo.clienteId.value,
							dados: { ...vivo.alvo, estado: vivo.estado },
						})
					}
					return { id: vivo.id.value }
				}
			}

			const interesse = Interesse.criar({
				...alvo,
				clienteId: cliente.id.value,
				corretorId: cliente.corretorId?.value ?? (ctx.usuario as AuthenticatedUser).id,
				observacao: input.observacao ?? null,
			})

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
