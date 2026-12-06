import { db } from '@shared/db/drizzle'
import { eventoPedidoTitular, pedidoTitular } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { PedidoDoTitular } from '@titular/entities'
import {
	type CanalPedido,
	type CanalResposta,
	type EnvioResposta,
	ESTADOS_FINAIS,
	type EstadoPedido,
	type MeioConfirmacao,
	type MotivoRecusa,
	type TipoEventoPedido,
	type TipoPedido,
} from '@titular/enums'
import { and, asc, eq, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type EventoGravado, PedidoDoTitularRepository } from './PedidoDoTitularRepository'

type Row = typeof pedidoTitular.$inferSelect

const toEntity = (row: Row): PedidoDoTitular =>
	PedidoDoTitular.restore({
		id: row.id,
		clienteId: row.clienteId,
		leadId: row.leadId,
		tipo: row.tipo as TipoPedido,
		estado: row.estado as EstadoPedido,
		canal: row.canal as CanalPedido,
		descricao: row.descricao,
		recebidoEm: row.recebidoEm,
		venceEm: row.venceEm,
		meioConfirmacao: row.meioConfirmacao as MeioConfirmacao | null,
		pausadoEm: row.pausadoEm,
		estadoAntesDaPausa: row.estadoAntesDaPausa as EstadoPedido | null,
		motivoRecusa: row.motivoRecusa as MotivoRecusa | null,
		respostaEmail: row.respostaEmail as EnvioResposta | null,
		respostaCanal: row.respostaCanal as CanalResposta | null,
		registradoPor: row.registradoPor,
		encerradoEm: row.encerradoEm,
		titularApagadoEm: row.titularApagadoEm,
		/** O CHECK `pedido_titular_copia_inteira` garante as quatro juntas; basta olhar uma. */
		copia:
			row.copiaChavePdf && row.copiaChaveZip && row.copiaGeradaEm && row.copiaExpiraEm
				? {
						chavePdf: row.copiaChavePdf,
						chaveZip: row.copiaChaveZip,
						geradaEm: row.copiaGeradaEm,
						expiraEm: row.copiaExpiraEm,
					}
				: null,
	})

@injectable()
export class DrizzlePedidoDoTitularRepository extends PedidoDoTitularRepository {
	async findById(id: string, tx?: Transaction): Promise<PedidoDoTitular | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(pedidoTitular).where(eq(pedidoTitular.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	override async findByIdForUpdate(id: string, tx: Transaction): Promise<PedidoDoTitular | null> {
		const [row] = await tx.select().from(pedidoTitular).where(eq(pedidoTitular.id, id)).limit(1).for('update')
		return row ? toEntity(row) : null
	}

	/**
	 * Conflita no `id`: o pedido nasce uma vez e depois só anda de estado. Sem transação de fora,
	 * abre uma — pedido e histórico caem ou ficam juntos.
	 */
	async save(pedido: PedidoDoTitular, tx?: Transaction): Promise<void> {
		if (!tx) return db.transaction(t => this.save(pedido, t))

		/**
		 * O titular entra só no insert: quem o muda é o vínculo do lead ao cliente (`passarDoLeadAoCliente`) e a exclusão do
		 * lead sem cliente (`LeadRepository.apagarSemCliente`, D-35), que também grava `titular_apagado_em`.
		 */
		const {
			id,
			clienteId,
			leadId,
			titularApagadoEm: _,
			tipo,
			canal,
			descricao,
			recebidoEm,
			registradoPor,
			copia,
			...mutaveis
		} = pedido.props()
		const valores = {
			...mutaveis,
			copiaChavePdf: copia?.chavePdf ?? null,
			copiaChaveZip: copia?.chaveZip ?? null,
			copiaGeradaEm: copia?.geradaEm ?? null,
			copiaExpiraEm: copia?.expiraEm ?? null,
			updatedAt: new Date(),
		}
		await tx
			.insert(pedidoTitular)
			.values({ id, clienteId, leadId, tipo, canal, descricao, recebidoEm, registradoPor, ...valores })
			.onConflictDoUpdate({ target: pedidoTitular.id, set: valores })

		if (pedido.eventosNovos.length > 0) {
			await tx
				.insert(eventoPedidoTitular)
				.values(pedido.eventosNovos.map(evento => ({ ...evento, pedidoId: id })))
		}
		pedido.marcarEventosGravados()
	}

	override async travarDoLead(leadId: string, tx: Transaction): Promise<void> {
		await tx
			.select({ id: pedidoTitular.id })
			.from(pedidoTitular)
			.where(eq(pedidoTitular.leadId, leadId))
			.orderBy(asc(pedidoTitular.id))
			.for('update')
	}

	/**
	 * Um `UPDATE` só, sem ler os pedidos: quem vincula já travou o lead, e um pedido novo do lead (que toma
	 * `KEY SHARE` nele pela FK) espera o vínculo terminar — e então o `RegistrarPedido` o acha com cliente.
	 * Um pedido travado por uma ação em curso (`carregarPedido`) é esperado aqui: nenhuma ação sobre o pedido
	 * trava o lead, então não há ciclo.
	 */
	async passarDoLeadAoCliente(leadId: string, clienteId: string, tx?: Transaction): Promise<string[]> {
		const linhas = await (tx ?? db)
			.update(pedidoTitular)
			.set({ clienteId, leadId: null, updatedAt: new Date() })
			.where(eq(pedidoTitular.leadId, leadId))
			.returning({ id: pedidoTitular.id })
		return linhas.map(l => l.id)
	}

	async abertosDoLead(leadId: string, tx?: Transaction): Promise<PedidoDoTitular[]> {
		const linhas = await (tx ?? db)
			.select()
			.from(pedidoTitular)
			.where(and(eq(pedidoTitular.leadId, leadId), notInArray(pedidoTitular.estado, [...ESTADOS_FINAIS])))
			.orderBy(asc(pedidoTitular.id))
		return linhas.map(toEntity)
	}

	async eventos(pedidoId: string, tx?: Transaction): Promise<EventoGravado[]> {
		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(eventoPedidoTitular)
			.where(eq(eventoPedidoTitular.pedidoId, pedidoId))
			.orderBy(asc(eventoPedidoTitular.em), asc(eventoPedidoTitular.ordem))
		return rows.map(({ pedidoId: _, ordem: __, tipo, ...evento }) => ({
			...evento,
			tipo: tipo as TipoEventoPedido,
		}))
	}
}
