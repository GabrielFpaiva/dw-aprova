import type { ApplicationErrors } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoRepository } from '@identificacao/repositories'
import type { ApplicationErrors as ErrosDoLead } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { EmailSchema } from '@shared/objects/Email'
import { TelefoneSchema } from '@shared/objects/Telefone'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EditarContatoDoClienteInputSchema = z
	.object({ id: z.uuid(), email: EmailSchema.optional(), telefone: TelefoneSchema.optional() })
	.refine(v => v.email !== undefined || v.telefone !== undefined, {
		message: 'informe o e-mail ou o telefone',
	})

export const EditarContatoDoClienteOutputSchema = z.object({
	campos: z.array(z.enum(['email', 'telefone'])),
	sessoesRevogadas: z.number(),
})

/**
 * O "Editar contato" do detalhe do cliente (task 29, frente 1). Existe porque o app manda o cliente cadastrado sem
 * e-mail falar com a DW (decisão de 15/10), e o corretor precisa de onde pôr o e-mail.
 *
 * **O e-mail mudou, as sessões do app caem.** O código de acesso vai para o e-mail do cadastro; quem entrou com o
 * e-mail de antes não pode seguir dentro.
 *
 * **O telefone vai também à cópia do lead** (decisão do Gabriel, 16/10), como na correção do titular
 * (`corrigirCopiaDoContato`), e é recusado (`TELEFONE_DE_OUTRO_LEAD`) quando já está em outro lead: seriam a mesma
 * pessoa, e quem junta é o vínculo do Gerente. Travas: o cliente e depois o lead dele, a ordem do `CorrigirDados`.
 * A conferência não trava a captura: um lead novo com o mesmo WhatsApp no mesmo instante passa (aceito).
 *
 * Pode o corretor da carteira e o Gerente (o mesmo alcance de `DeclararRenda`, mais o Gerente). A auditoria diz os
 * campos, nunca os valores.
 */
@injectable()
export class EditarContatoDoCliente extends Handler<
	typeof EditarContatoDoClienteInputSchema,
	typeof EditarContatoDoClienteOutputSchema
> {
	readonly name = 'editar_contato_do_cliente'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = EditarContatoDoClienteInputSchema
	readonly outputSchema = EditarContatoDoClienteOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly sessoes: SessaoRepository,
		private readonly leads: LeadRepository,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(input.id, tx)
			if (!cliente || !alcanca(escopoDe(ctx.usuario as AuthenticatedUser), cliente.corretorId?.value ?? null))
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')

			const noCadastro = cliente.editarContato({ email: input.email, telefone: input.telefone })
			const lead =
				input.telefone !== undefined ? await this.leads.findByClienteIdForUpdate(cliente.id.value, tx) : null
			const naCopia = lead ? lead.corrigirCopiaDoContato({ telefone: input.telefone }) : []
			const campos = (['email', 'telefone'] as const).filter(
				c => noCadastro.includes(c) || (naCopia as string[]).includes(c),
			)
			if (
				input.telefone !== undefined &&
				campos.includes('telefone') &&
				(await this.leads.existeOutroComTelefone(input.telefone, lead?.id.value ?? null, tx))
			)
				throw new BaseError<ErrosDoLead>('TELEFONE_DE_OUTRO_LEAD')

			await this.clientes.save(cliente, tx)
			if (lead && naCopia.length > 0) await this.leads.gravarContato(lead, tx)
			const sessoesRevogadas = campos.includes('email')
				? await this.sessoes.revogarDoCliente(cliente.id.value, new Date(), tx)
				: 0
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: cliente.id.value,
				clienteId: cliente.id.value,
				dados: { campos, sessoesRevogadas },
			})
			return { campos, sessoesRevogadas }
		})
	}
}
