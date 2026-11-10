// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
import { ausente, contatoCompleto, telaNoApp } from '@jornada/objects'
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
 * alcançar também quem já passou do começo sem eles. Só preenche o que falta: com o contato já completo no cadastro não
 * grava nem audita e devolve a resposta (trocar o contato é do "Editar contato" do Hub, que trava e registra). Com ele
 * incompleto, grava só o campo que falta (o presente fica, mesmo que o corpo traga outro); a cópia do telefone no lead do cliente só vai quando nenhum outro lead tem o número, e
 * nunca recusa por isso (D-13): o WhatsApp de outro lead é problema do Hub, não da pessoa que digita no app.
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
			const resposta = () => ({
				estado: jornada.estado,
				telaAtual: telaNoApp(jornada, this.provaDeVida.configurado, cliente),
			})
			// só preenche o que falta: trocar um contato completo é do "Editar contato" do Hub, que trava e registra
			if (contatoCompleto(cliente)) {
				// o `Handler` que registra exige um evento por execução: o que não gravou nada sai como `repetida`
				await this.auditar(tx, ctx, {
					entidade: 'cliente',
					entidadeId: cliente.id.value,
					clienteId,
					dados: { repetida: true },
				})
				return resposta()
			}
			const lead = await this.leads.findByClienteIdForUpdate(clienteId, tx)
			// só o campo ausente entra; o presente fica, mesmo que o corpo traga outro valor
			const faltaNome = ausente(cliente.nome)
			const faltaTelefone = ausente(cliente.telefone)
			const naCopia = lead && faltaTelefone ? lead.corrigirCopiaDoContato({ telefone: input.whatsapp }) : []
			cliente.informarDados({
				...(faltaNome ? { nome: input.nome } : {}),
				...(faltaTelefone ? { telefone: input.whatsapp } : {}),
			})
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
				dados: { repetida: false },
			})
			return resposta()
		})
	}
}
