// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoRepository } from '@identificacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { PAPEIS_INTERNOS } from '@shared/auth/Papel'
import { avisadosDaCorrecao, correspondenteDaPreAnaliseAberta } from '@shared/notificacao/regras'
import { EmailSchema, TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { PedidoDoTitular } from '@titular/entities'
import type { ApplicationErrors } from '@titular/errors'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'

/** A ordem em que os campos se escrevem (no histórico do pedido e no aviso). */
const CAMPOS = ['nome', 'email', 'telefone', 'endereco'] as const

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
 * ter ido para a Caixa. Sem correspondente na negociação, ou sem negociação, o correspondente da pré-análise
 * aberta do cliente também é avisado (task 106.5, E-12): ele tem os documentos do onboarding. Nenhum
 * disponível, vão os administradores (`avisadosDaCorrecao`). O
 * aviso é o `AVISO_LGPD` que a regra de `corrigir_dados_do_titular` deriva do evento de auditoria, e
 * fica no histórico do pedido só quando alguém foi avisado de fato.
 *
 * O titular que é um lead da página de captura (task 75) só tem o nome e o WhatsApp que deixou: são os dois
 * que se corrigem (e-mail e endereço são `CAMPO_FORA_DO_LEAD`), no próprio lead. Ninguém a avisar: sem
 * cliente, não há negociação. Travas: o pedido e depois o lead — o vínculo do lead ao cliente trava os
 * pedidos do lead antes do lead, na mesma ordem.
 *
 * O cliente vinculado a um lead da captura (review da #194) tem no lead o nome e o WhatsApp que deixou lá, e a
 * cópia dos dados os mostra: a correção do nome e do telefone alcança essa cópia (`corrigirCopiaDoContato`).
 * O aviso sai só pelo que mudou no cadastro (`noCadastro` no evento), que é o que pode ter ido à Caixa: a
 * cópia no lead nunca vai, e avisar por ela mandaria atualizar no banco o que não mudou. Travas: o pedido, o
 * cliente e depois o lead dele — a ordem do vínculo e do aceite (cliente → lead).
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
		private readonly leads: LeadRepository,
		private readonly sessoes: SessaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const { id, ...dados } = input

		return this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, id, tx)
			pedido.exigirCorrecaoEmAnalise()
			if (pedido.leadId) return this.corrigirOLead(pedido, dados, tx, ctx)
			const clienteId = (pedido.clienteId as NonNullable<typeof pedido.clienteId>).value
			const cliente = await this.clientes.findByIdForUpdate(clienteId, tx)
			if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: clienteId })

			const noCadastro = cliente.corrigirDados(dados)
			const leadDoCliente =
				dados.nome !== undefined || dados.telefone !== undefined
					? await this.leads.findByClienteIdForUpdate(clienteId, tx)
					: null
			const naCopia = leadDoCliente
				? leadDoCliente.corrigirCopiaDoContato({ nome: dados.nome, telefone: dados.telefone })
				: []
			const campos = CAMPOS.filter(c => noCadastro.includes(c) || (naCopia as string[]).includes(c))
			if (campos.length === 0) throw new BaseError<ApplicationErrors>('CORRECAO_SEM_CAMPOS', { id })
			pedido.registrarCorrecao(campos, usuario.id)

			const negociacao =
				noCadastro.length > 0 ? await this.negociacoes.findAtivaDoCliente(cliente.id.value, tx) : null
			// sem correspondente na negociação, o da pré-análise aberta (task 106.5, E-12): ele analisa os documentos
			const correspondenteId =
				noCadastro.length === 0
					? null
					: (negociacao?.correspondenteId?.value ??
						(await correspondenteDaPreAnaliseAberta(cliente.id.value, tx)))
			const avisados =
				negociacao || correspondenteId
					? await avisadosDaCorrecao(
							{ correspondenteId, corretorId: negociacao?.corretorId.value ?? null },
							usuario.id,
							tx,
						)
					: []
			pedido.registrarAviso(avisados, usuario.id)

			await this.clientes.save(cliente, tx)
			// o código do app vai para o e-mail do cadastro: com ele trocado, quem entrou antes sai (task 29)
			if (noCadastro.includes('email')) await this.sessoes.revogarDoCliente(cliente.id.value, new Date(), tx)
			if (leadDoCliente && naCopia.length > 0) await this.leads.gravarContato(leadDoCliente, tx)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: cliente.id.value,
				dados: {
					campos,
					avisados: avisados.map(a => a.id),
					...(noCadastro.length === campos.length ? {} : { noCadastro }),
				},
			})

			return { campos, avisados: avisados.map(a => a.papel) }
		})
	}

	/** O lead da captura (task 75): o nome e o WhatsApp, no próprio lead, sem ninguém a avisar. */
	private async corrigirOLead(
		pedido: PedidoDoTitular,
		dados: Omit<this['input'], 'id'>,
		tx: Transaction,
		ctx: ExecutionContext,
	): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		if (dados.email !== undefined || dados.endereco !== undefined) {
			throw new BaseError<ApplicationErrors>('CAMPO_FORA_DO_LEAD', { id: pedido.id.value })
		}
		const leadId = (pedido.leadId as NonNullable<typeof pedido.leadId>).value
		const lead = await this.leads.findById(leadId, { tipo: 'TODOS' }, tx)
		if (!lead) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO', { id: leadId })

		const campos = lead.corrigirContato({ nome: dados.nome, telefone: dados.telefone })
		if (campos.length === 0)
			throw new BaseError<ApplicationErrors>('CORRECAO_SEM_CAMPOS', { id: pedido.id.value })
		pedido.registrarCorrecao(campos, usuario.id)

		await this.leads.gravarContato(lead, tx)
		await this.pedidos.save(pedido, tx)
		await this.auditar(tx, ctx, {
			entidade: 'pedido_titular',
			entidadeId: pedido.id.value,
			clienteId: null,
			dados: { campos, avisados: [] },
		})
		return { campos, avisados: [] }
	}
}
