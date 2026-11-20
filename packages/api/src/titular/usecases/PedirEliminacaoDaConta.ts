// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, ESTADOS_FINAIS, EstadoPedido, MotivoRecusa, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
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

export const situacaoNoApp = (pedido: PedidoDoTitular): z.infer<typeof SituacaoNoApp> => {
	switch (pedido.estado) {
		case EstadoPedido.RECEBIDO:
		case EstadoPedido.IDENTIDADE_CONFIRMADA:
			return 'RECEBIDO'
		case EstadoPedido.EM_ANALISE:
		case EstadoPedido.AGUARDANDO_TITULAR:
			return 'EM_ANALISE'
		case EstadoPedido.RESPONDIDO:
			return 'CONCLUIDO'
		case EstadoPedido.RECUSADO:
			return pedido.motivoRecusa === MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA
				? 'ENCERRADO'
				: 'MANTIDO_POR_OBRIGACAO_LEGAL'
	}
}

export const PedirEliminacaoDaContaInputSchema = z.object({})
export const PedirEliminacaoDaContaOutputSchema = z.object({ pedidoId: z.string(), situacao: SituacaoNoApp })

const DESCRICAO = 'Pedido de exclusão da conta e dos dados feito pelo titular dentro do app.'

/**
 * A Apple (5.1.1(v)) exige que o app deixe o cliente iniciar a exclusão da conta. Aqui isso abre um pedido
 * `ELIMINACAO` do fluxo LGPD que já existe: a equipe analisa e pode recusar por obrigação legal. Nada é apagado
 * na hora.
 *
 * O titular é o `ctx.clienteId` do token, nunca o corpo. A identidade nasce **não confirmada** (`RECEBIDO`, sem
 * `meioConfirmacao`): o CPF e o código provam o acesso ao app, mas quem confirma a identidade para apagar dado é a
 * equipe, como em qualquer pedido do titular. O pedido nasce sem usuário da equipe (`registradoPor` nulo, canal APP).
 *
 * Idempotente: o cliente é travado (`FOR UPDATE`) antes de ler o último pedido, então dois toques simultâneos
 * se enfileiram e o segundo acha o primeiro, aberto, e o devolve.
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

			const ultimo = await this.pedidos.ultimoDeEliminacaoDoCliente(clienteId, tx)
			const dados = { tipo: TipoPedido.ELIMINACAO, canal: CanalPedido.APP }
			if (ultimo && !ESTADOS_FINAIS.has(ultimo.estado)) {
				// O toque repetido também fica na trilha (todo `registra` audita), mas não cria pedido.
				await this.auditar(tx, ctx, {
					entidade: 'pedido_titular',
					entidadeId: ultimo.id.value,
					clienteId,
					dados,
				})
				return { pedidoId: ultimo.id.value, situacao: situacaoNoApp(ultimo) }
			}

			const agora = new Date()
			const pedido = PedidoDoTitular.registrar(
				{
					clienteId,
					tipo: TipoPedido.ELIMINACAO,
					canal: CanalPedido.APP,
					descricao: DESCRICAO,
					recebidoEm: agora,
					registradoPor: null,
				},
				agora,
			)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId,
				dados,
			})

			return { pedidoId: pedido.id.value, situacao: situacaoNoApp(pedido) }
		})
	}
}
