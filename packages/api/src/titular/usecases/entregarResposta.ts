import type { ClienteRepository } from '@cliente/repositories'
import { db } from '@shared/db/drizzle'
import type { CopiaStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { CopiaDoPedido, PedidoDoTitular } from '@titular/entities'
import { type CanalResposta, EnvioResposta, EstadoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
import { codigoDoErro, type Resposta, type RespostaAoTitular } from '@titular/objects'
import type { PedidoDoTitularRepository } from '@titular/repositories'
import { z } from 'zod'
import { linksDaCopia } from './linksDaCopia'

export const RespostaEnviadaSchema = z.object({
	estado: z.enum(EstadoPedido),
	respostaEmail: z.enum(EnvioResposta),
})

/**
 * O e-mail do titular do pedido, ou `null`. O cliente pode ter; o lead da página de captura (task 75)
 * nunca tem — deixou só nome e WhatsApp —, e a resposta a ele sai pelo canal que quem atende informa.
 */
export async function emailDoTitular(
	clientes: ClienteRepository,
	pedido: PedidoDoTitular,
	tx: Transaction,
): Promise<string | null> {
	if (!pedido.clienteId) return null
	const cliente = await clientes.findById(pedido.clienteId.value, tx)
	if (!cliente)
		throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId.value })
	return cliente.email
}

/**
 * Por onde a resposta sai: e-mail quando o titular tem (`canal` nulo), senão o canal que o
 * administrador informou. Sem e-mail e sem canal, a resposta não teria como ter chegado a ele.
 */
export function entregaPara(
	email: string | null,
	canal: CanalResposta | undefined,
	pedidoId: string,
): { canal: CanalResposta | null } {
	if (email) return { canal: null }
	if (!canal) throw new BaseError<ApplicationErrors>('RESPOSTA_SEM_CANAL', { id: pedidoId })
	return { canal }
}

/**
 * O envio lógico da resposta de um pedido: a resposta (ou a recusa) e todos os reenvios dela usam
 * a mesma chave, e o provedor não entrega em dobro o que já tinha aceitado (`RespostaAoTitular`).
 */
export const envioDaResposta = (pedidoId: string) => `titular/${pedidoId}/resposta`

/**
 * O e-mail do titular **agora**, lido na transação que grava o envio. Gerar a cópia leva tempo, e o
 * e-mail pode ter sido corrigido nesse meio (é um pedido LGPD de correção, afinal): mandar os links
 * ao endereço lido antes seria entregar os dados a quem o titular disse que não é ele.
 */
export async function emailAtual(
	clientes: ClienteRepository,
	pedido: PedidoDoTitular,
	tx: Transaction,
): Promise<string> {
	const email = await emailDoTitular(clientes, pedido, tx)
	if (!email) throw new BaseError<ApplicationErrors>('TITULAR_SEM_EMAIL', { id: pedido.id.value })
	return email
}

/**
 * Manda o e-mail depois do commit e grava o resultado numa transação curta. Chamado de dentro de
 * outra transação (`ctx.tx`), não envia: o que ainda pode ser desfeito não sai para o titular, e o
 * pedido fica `PENDENTE` para o reenvio.
 */
export async function entregarResposta(
	pedidos: PedidoDoTitularRepository,
	resposta: RespostaAoTitular,
	pedidoId: string,
	envio: Resposta,
	ctx: ExecutionContext,
	/** Pedido de cópia: os links são assinados aqui, depois do commit, e vão só no e-mail. */
	copia?: { copias: CopiaStorage; viva: CopiaDoPedido },
): Promise<EnvioResposta> {
	if (ctx.tx) return EnvioResposta.PENDENTE

	/**
	 * A resposta já está gravada: nada daqui para a frente vira erro da requisição. Se gravar o
	 * resultado falhar, o pedido fica `PENDENTE` e o reenvio vale depois de `ENVIO_ESQUECIDO_MS`.
	 * Assinar os links também mora aqui dentro: o storage fora do ar deixa a resposta `PENDENTE`
	 * para o reenvio, em vez de virar 500 de uma resposta que já foi gravada.
	 */
	try {
		const links = copia ? await linksDaCopia(copia.copias, copia.viva) : undefined
		const resultado = await resposta.enviar({ ...envio, links })
		return await db.transaction(async tx => {
			const pedido = await pedidos.findByIdForUpdate(pedidoId, tx)
			if (!pedido || pedido.respostaEmail !== EnvioResposta.PENDENTE) {
				return pedido?.respostaEmail ?? EnvioResposta.PENDENTE
			}
			pedido.registrarEnvio(resultado)
			await pedidos.save(pedido, tx)
			return resultado
		})
	} catch (erro) {
		console.error('titular: resultado do envio não gravado', { pedidoId, codigo: codigoDoErro(erro) })
		return EnvioResposta.PENDENTE
	}
}
