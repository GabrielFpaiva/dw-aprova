// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthErrors } from '@shared/auth'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, ESTADOS_FINAIS, EstadoPedido, MotivoRecusa, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { type PedidoDoApp, PedidoDoAppRepository, PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** O que o app mostra, sem expor o texto interno da equipe nem o motivo exato da recusa. */
export const SituacaoNoApp = z.enum([
	'RECEBIDO',
	'EM_ANALISE',
	'CONCLUIDO',
	'MANTIDO_POR_OBRIGACAO_LEGAL',
	/** O pedido foi encerrado sem a identidade confirmada: nada foi apagado e o cliente pode pedir de novo. */
	'ENCERRADO',
])

/** Sem pedido do titular ainda (a equipe não acolheu), o cliente vê "recebido". */
export const situacaoNoApp = (titular: PedidoDoTitular | null): z.infer<typeof SituacaoNoApp> => {
	if (!titular) return 'RECEBIDO'
	switch (titular.estado) {
		case EstadoPedido.RECEBIDO:
		case EstadoPedido.IDENTIDADE_CONFIRMADA:
			return 'RECEBIDO'
		case EstadoPedido.EM_ANALISE:
		case EstadoPedido.AGUARDANDO_TITULAR:
			return 'EM_ANALISE'
		case EstadoPedido.RESPONDIDO:
			return 'CONCLUIDO'
		case EstadoPedido.RECUSADO:
			return titular.motivoRecusa === MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA
				? 'ENCERRADO'
				: 'MANTIDO_POR_OBRIGACAO_LEGAL'
	}
}

/** O pedido do titular que a equipe abriu a partir do pedido do app, se já abriu. */
export const titularDoApp = (
	doApp: PedidoDoApp,
	pedidos: PedidoDoTitularRepository,
	tx?: Transaction,
): Promise<PedidoDoTitular | null> =>
	doApp.pedidoId ? pedidos.findById(doApp.pedidoId, tx) : Promise.resolve(null)

export const PedirEliminacaoDaContaInputSchema = z.object({})
export const PedirEliminacaoDaContaOutputSchema = z.object({ pedidoId: z.string(), situacao: SituacaoNoApp })

/**
 * A Apple (5.1.1(v)) exige que o app deixe o cliente iniciar a exclusão da conta. Aqui isso grava um pedido
 * (`pedido_eliminacao_do_app`) que a equipe acolhe (`AcolherPedidoDoApp`) e que vira o `pedido_titular` `ELIMINACAO` do
 * fluxo LGPD, com o prazo contado de agora. A equipe pode recusar por obrigação legal. Nada é apagado na hora.
 *
 * O titular é o `ctx.clienteId` do token, nunca o corpo. A identidade fica **não confirmada**: o CPF e o código provam o
 * acesso ao app, mas quem confirma a identidade para apagar dado é a equipe, como em qualquer pedido do titular.
 *
 * Idempotente: o cliente é travado (`FOR UPDATE`) antes de ler o último pedido, então dois toques simultâneos
 * se enfileiram e o segundo acha o primeiro, aberto, e o devolve. O índice parcial do banco é a segunda linha de defesa.
 */
@injectable()
export class PedirEliminacaoDaConta extends Handler<
	typeof PedirEliminacaoDaContaInputSchema,
	typeof PedirEliminacaoDaContaOutputSchema
> {
	readonly name = 'pedir_eliminacao_da_conta'
	readonly auditoria = 'registra'
	/** Público no sentido de não exigir conta de equipe: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = PedirEliminacaoDaContaInputSchema
	readonly outputSchema = PedirEliminacaoDaContaOutputSchema

	constructor(
		private readonly doApp: PedidoDoAppRepository,
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })

		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(clienteId, tx)
			if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: clienteId })

			const dados = { tipo: TipoPedido.ELIMINACAO, canal: CanalPedido.APP }
			const ultimo = await this.doApp.ultimoDoCliente(clienteId, tx)
			if (ultimo) {
				const titular = await titularDoApp(ultimo, this.pedidos, tx)
				if (!titular || !ESTADOS_FINAIS.has(titular.estado)) {
					// O toque repetido também fica na trilha (todo `registra` audita), mas não cria pedido.
					await this.auditar(tx, ctx, {
						entidade: 'pedido_eliminacao_do_app',
						entidadeId: ultimo.id,
						clienteId,
						dados,
					})
					return { pedidoId: ultimo.id, situacao: situacaoNoApp(titular) }
				}
			}

			const id = new Id().value
			await this.doApp.insert({ id, clienteId, recebidoEm: new Date(), pedidoId: null }, tx)
			await this.auditar(tx, ctx, { entidade: 'pedido_eliminacao_do_app', entidadeId: id, clienteId, dados })
			return { pedidoId: id, situacao: 'RECEBIDO' as const }
		})
	}
}
