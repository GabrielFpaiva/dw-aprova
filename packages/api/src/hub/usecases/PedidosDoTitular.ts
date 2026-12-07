// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ABAS_DE_PEDIDOS, LeiturasDoHub } from '@hub/repositories'
import { BaseError } from '@shared/types/BaseError'
import { Handler } from '@shared/types/Handler'
import {
	CanalPedido,
	CanalResposta,
	EnvioResposta,
	EstadoPedido,
	MeioConfirmacao,
	MotivoRecusa,
	TipoEventoPedido,
	TipoPedido,
} from '@titular/enums'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const FilaDePedidosDoTitularInputSchema = z.object({
	aba: z.enum(ABAS_DE_PEDIDOS).optional(),
	tipo: z.enum(TipoPedido).optional(),
	busca: z.string().trim().max(120).optional(),
})

export const FilaDePedidosDoTitularOutputSchema = z.object({
	indicadores: z.object({
		abertos: z.number(),
		aguardandoTitular: z.number(),
		vencemEmAte3Dias: z.number(),
		proximoVencimento: z.date().nullable(),
		respondidosNoMes: z.number(),
		recusadosNoMes: z.number(),
	}),
	abas: z.record(z.enum(ABAS_DE_PEDIDOS), z.number()),
	pedidos: z.array(
		z.object({
			id: z.string(),
			titular: z.string().nullable(),
			ehLead: z.boolean(),
			tipo: z.enum(TipoPedido),
			canal: z.enum(CanalPedido),
			recebidoEm: z.date(),
			diasRestantes: z.number().nullable(),
			pausado: z.boolean(),
			estado: z.enum(EstadoPedido),
			respostaEmail: z.enum(EnvioResposta).nullable(),
		}),
	),
})

/** A15 · Pedidos do titular: a fila ordenada pelo prazo, com os indicadores e as abas. */
@injectable()
export class FilaDePedidosDoTitular extends Handler<
	typeof FilaDePedidosDoTitularInputSchema,
	typeof FilaDePedidosDoTitularOutputSchema
> {
	readonly name = 'hub_fila_de_pedidos_do_titular'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = FilaDePedidosDoTitularInputSchema
	readonly outputSchema = FilaDePedidosDoTitularOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		return this.leituras.filaDePedidosDoTitular(this.relogio.agora(), input)
	}
}

export const TitularesParaPedidoInputSchema = z.object({
	busca: z.string().trim().max(120),
	/**
	 * Inclui o lead da página de captura sem cliente (task 75). Só o site que sabe mostrá-lo pede: o de antes
	 * montava "CPF null" e mandava `clienteId` nulo no registro.
	 */
	comLeads: z.stringbool().optional(),
})

export const TitularesParaPedidoOutputSchema = z.object({
	titulares: z.array(
		z.object({
			clienteId: z.string().nullable(),
			leadId: z.string().nullable(),
			nome: z.string().nullable(),
			cpf: z.string().nullable(),
			telefone: z.string().nullable(),
			ehLead: z.boolean(),
		}),
	),
})

/**
 * A busca do titular no diálogo "Registrar pedido" (A15.1). Cliente e lead; CPF mascarado. Com `comLeads`,
 * também o lead da página de captura que ainda não tem cliente (task 75), pelo nome ou pelo WhatsApp.
 */
@injectable()
export class TitularesParaPedido extends Handler<
	typeof TitularesParaPedidoInputSchema,
	typeof TitularesParaPedidoOutputSchema
> {
	readonly name = 'hub_titulares_para_pedido'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = TitularesParaPedidoInputSchema
	readonly outputSchema = TitularesParaPedidoOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input']): Promise<this['output']> {
		return { titulares: await this.leituras.titularesParaPedido(input.busca, input.comLeads ?? false) }
	}
}

export const DetalheDoPedidoDoTitularInputSchema = z.object({ id: z.uuid() })

export const DetalheDoPedidoDoTitularOutputSchema = z.object({
	pedido: z.object({
		id: z.string(),
		tipo: z.enum(TipoPedido),
		canal: z.enum(CanalPedido),
		estado: z.enum(EstadoPedido),
		descricao: z.string(),
		recebidoEm: z.date(),
		venceEm: z.date(),
		diasRestantes: z.number().nullable(),
		meioConfirmacao: z.enum(MeioConfirmacao).nullable(),
		motivoRecusa: z.enum(MotivoRecusa).nullable(),
		respostaEmail: z.enum(EnvioResposta).nullable(),
		respostaCanal: z.enum(CanalResposta).nullable(),
		registradoPor: z.string().nullable(),
		encerradoEm: z.date().nullable(),
	}),
	titular: z.object({
		/** Um dos dois: o cliente, ou o lead da página de captura sem cliente (task 75). */
		clienteId: z.string().nullable(),
		leadId: z.string().nullable(),
		nome: z.string().nullable(),
		cpf: z.string().nullable(),
		email: z.string().nullable(),
		telefone: z.string().nullable(),
		endereco: z.string().nullable(),
		ehLead: z.boolean(),
		/** O titular, um lead sem cliente, foi apagado (D-35): o pedido encerrado ficou sem ninguém. */
		apagado: z.boolean(),
		negociacaoAtiva: z.boolean(),
		situacao: z.object({
			negociacao: z.object({ id: z.string(), etapa: z.string() }).nullable(),
			processo: z.object({ id: z.string(), etapa: z.string(), protocolo: z.string().nullable() }).nullable(),
			contratoAssinado: z.boolean(),
			corretor: z.string().nullable(),
			correspondente: z.string().nullable(),
		}),
	}),
	respostaSugerida: z.string().nullable(),
	conversasDaDuda: z.object({ ligadas: z.number(), soltas: z.number() }).nullable(),
	copia: z
		.object({
			geradaEm: z.date(),
			expiraEm: z.date(),
			expirada: z.boolean(),
			secoes: z.number(),
			arquivos: z.number(),
			bytes: z.number(),
		})
		.nullable(),
	historico: z.array(
		z.object({
			id: z.string(),
			tipo: z.enum(TipoEventoPedido),
			em: z.date(),
			autor: z.string().nullable(),
			texto: z.string().nullable(),
			dados: z.record(z.string(), z.unknown()),
		}),
	),
})

/**
 * A16 · O pedido: cabeçalho, quadro "Pedido", histórico com os comentários internos. E-mail,
 * telefone e endereço saem inteiros — são o que o diálogo de correção mostra para corrigir, e só
 * quem atende o titular lê esta rota.
 */
@injectable()
export class DetalheDoPedidoDoTitular extends Handler<
	typeof DetalheDoPedidoDoTitularInputSchema,
	typeof DetalheDoPedidoDoTitularOutputSchema
> {
	readonly name = 'hub_detalhe_do_pedido_do_titular'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = DetalheDoPedidoDoTitularInputSchema
	readonly outputSchema = DetalheDoPedidoDoTitularOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input']): Promise<this['output']> {
		const detalhe = await this.leituras.detalheDoPedidoDoTitular(this.relogio.agora(), input.id)
		if (!detalhe) throw new BaseError('PEDIDO_NAO_ENCONTRADO', { id: input.id })
		return detalhe
	}
}
