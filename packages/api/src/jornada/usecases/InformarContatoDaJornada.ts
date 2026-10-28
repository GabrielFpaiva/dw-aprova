// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
import { telaNoApp } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthErrors } from '@shared/auth'
import { TelefoneComDdiSchema } from '@shared/objects/Telefone'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const InformarContatoDaJornadaInputSchema = z.object({
	nome: z.string().trim().min(2).max(120),
	whatsapp: TelefoneComDdiSchema,
})
export const InformarContatoDaJornadaOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
})

/**
 * O passo "Dados de contato" do app (task 119, D-3): o nome e o WhatsApp entram em qualquer estado da jornada, para
 * alcançar também quem já passou do começo sem eles. Grava sempre no cadastro; a cópia do telefone no lead do cliente
 * só vai quando nenhum outro lead tem o número, e nunca recusa por isso (D-13): o WhatsApp de outro lead é problema do
 * Hub, não da pessoa que digita no app. O "Editar contato" do Hub segue recusando.
 *
 * Travas: o cliente e depois o lead dele, como o `CriarConta`. A jornada só é lida, para a tela da resposta.
 */
@injectable()
export class InformarContatoDaJornada extends Handler<
	typeof InformarContatoDaJornadaInputSchema,
	typeof InformarContatoDaJornadaOutputSchema
> {
	readonly name = 'contato_informado'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = InformarContatoDaJornadaInputSchema
	readonly outputSchema = InformarContatoDaJornadaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly leads: LeadRepository,
		private readonly jornadas: JornadaRepository,
		private readonly provaDeVida: ProvaDeVidaProvider,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(clienteId, tx)
			const jornada = await this.jornadas.findByClienteId(clienteId, tx)
			if (!cliente || !jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			const lead = await this.leads.findByClienteIdForUpdate(clienteId, tx)
			const naCopia = lead ? lead.corrigirCopiaDoContato({ telefone: input.whatsapp }) : []
			cliente.informarDados({ nome: input.nome, telefone: input.whatsapp })
			await this.clientes.save(cliente, tx)
			if (
				lead &&
				naCopia.length > 0 &&
				!(await this.leads.existeOutroComTelefone(input.whatsapp, lead.id.value, tx))
			) {
				await this.leads.gravarContato(lead, tx)
			}
			// nunca o nome nem o telefone: a auditoria diz só que o contato foi informado
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: cliente.id.value,
				clienteId,
				dados: {},
			})
			return { estado: jornada.estado, telaAtual: telaNoApp(jornada, this.provaDeVida.configurado, cliente) }
		})
	}
}
