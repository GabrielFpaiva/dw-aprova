// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { PAPEIS_INTERNOS } from '@shared/auth/Papel'
import { avisadosDaCorrecao } from '@shared/notificacao/regras'
import { EmailSchema, TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { ApplicationErrors } from '@titular/errors'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'

/** A mesma normalização do cadastro manual (`CadastrarCliente`): e-mail minúsculo, telefone só dígitos. */
export const CorrigirDadosInputSchema = z.object({
	id: z.uuid(),
	nome: z.string().trim().min(2).max(120).optional(),
	email: EmailSchema.optional(),
	telefone: TelefoneSchema.optional(),
	endereco: z.string().trim().min(5).max(300).optional(),
})

export const CorrigirDadosOutputSchema = z.object({
	campos: z.array(z.enum(['nome', 'email', 'telefone', 'endereco'])),
	/** Os papéis de quem foi avisado: correspondente e corretor, ou os administradores no lugar deles. */
	avisados: z.array(z.enum(PAPEIS_INTERNOS)),
})

/**
 * A correção a pedido do titular (P.O., 5.1): nome, e-mail, telefone e endereço. CPF não — é a
 * identidade da pessoa no sistema.
 *
 * Com negociação ativa, o correspondente e o corretor dela são avisados (P.O., 5.2): o dado pode já
 * ter ido para a Caixa. Nenhum dos dois disponível, vão os administradores (`avisadosDaCorrecao`). O
 * aviso é o `AVISO_LGPD` que a regra de `corrigir_dados_do_titular` deriva do evento de auditoria, e
 * fica no histórico do pedido só quando alguém foi avisado de fato.
 */
@injectable()
export class CorrigirDados extends Handler<
	typeof CorrigirDadosInputSchema,
	typeof CorrigirDadosOutputSchema
> {
	readonly name = 'corrigir_dados_do_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = CorrigirDadosInputSchema
	readonly outputSchema = CorrigirDadosOutputSchema

	constructor(
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly clientes: ClienteRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const { id, ...dados } = input

		return this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, id, tx)
			pedido.exigirCorrecaoEmAnalise()
			const cliente = await this.clientes.findByIdForUpdate(pedido.clienteId.value, tx)
			if (!cliente)
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId.value })

			const campos = cliente.corrigirDados(dados)
			if (campos.length === 0) throw new BaseError<ApplicationErrors>('CORRECAO_SEM_CAMPOS', { id })
			pedido.registrarCorrecao(campos, usuario.id)

			const negociacao = await this.negociacoes.findAtivaDoCliente(cliente.id.value, tx)
			const avisados = negociacao
				? await avisadosDaCorrecao(
						{
							correspondenteId: negociacao.correspondenteId?.value ?? null,
							corretorId: negociacao.corretorId.value,
						},
						usuario.id,
						tx,
					)
				: []
			pedido.registrarAviso(avisados, usuario.id)

			await this.clientes.save(cliente, tx)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: cliente.id.value,
				dados: { campos, avisados: avisados.map(a => a.id) },
			})

			return { campos, avisados: avisados.map(a => a.papel) }
		})
	}
}
