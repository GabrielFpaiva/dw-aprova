// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors, DomainErrors } from '@jornada/errors'
import { telaNoApp } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { ApplicationErrors as ErrosDoLead } from '@lead/errors'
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

/**
 * Tudo ou nada (task 119, D-3): sem corpo, a conta usa o contato que o cadastro já tem (a 05H); com corpo, o nome e o
 * WhatsApp juntos. `{ nome }` sozinho não passa em nenhum dos dois.
 */
export const CriarContaInputSchema = z.union([
	z.object({}).strict(),
	z.object({
		nome: z.string().trim().min(2).max(120),
		whatsapp: TelefoneComDdiSchema,
	}),
])
export const CriarContaOutputSchema = z.object({ estado: z.enum(EstadoJornada), telaAtual: z.enum(TelaId) })

/**
 * A conta sem senha (task 29, frente 4, decisão 6). O acesso é o CPF com o código no e-mail (frente 1), e o e-mail já
 * veio na 04.1. Desde a task 119 a 05H cria a conta sem corpo, com o nome e o WhatsApp que o cadastro já tem; sem eles,
 * `CONTATO_NAO_INFORMADO`. Com corpo, ele grava o contato como antes, e o telefone vai também à cópia do lead e é
 * recusado quando já está em outro lead, a regra do "Editar contato" (#269). O estado vem antes do contato: repetido em
 * `CONTA_CRIADA` (toque duplo, recarga) devolve o estado sem erro, e fora de `CONTA_LIBERADA` é `TRANSICAO_INVALIDA`.
 *
 * Travas: o cliente, a jornada e o lead, na ordem do `InformarRenda` (cliente → jornada) e do crédito aplicado
 * (jornada → lead, review da #158).
 */
@injectable()
export class CriarConta extends Handler<typeof CriarContaInputSchema, typeof CriarContaOutputSchema> {
	readonly name = 'criar_conta'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = CriarContaInputSchema
	readonly outputSchema = CriarContaOutputSchema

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
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			if (!cliente || !jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			const repetida = jornada.estado === EstadoJornada.CONTA_CRIADA
			if (!repetida) {
				if (jornada.estado !== EstadoJornada.CONTA_LIBERADA) {
					throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA', { estado: jornada.estado })
				}
				if ('whatsapp' in input) {
					const lead = await this.leads.findByClienteIdForUpdate(clienteId, tx)
					const naCopia = lead ? lead.corrigirCopiaDoContato({ telefone: input.whatsapp }) : []
					const telefoneMuda = cliente.telefone !== input.whatsapp || naCopia.length > 0
					if (
						telefoneMuda &&
						(await this.leads.existeOutroComTelefone(input.whatsapp, lead?.id.value ?? null, tx))
					) {
						throw new BaseError<ErrosDoLead>('TELEFONE_DE_OUTRO_LEAD')
					}
					cliente.informarDados({ nome: input.nome, telefone: input.whatsapp })
					jornada.contaCriada()
					await this.clientes.save(cliente, tx)
					if (lead && naCopia.length > 0) await this.leads.gravarContato(lead, tx)
				} else {
					// a 05H: o contato vem do cadastro (a tela do contato o grava antes), nunca do corpo
					if (!cliente.nome?.trim() || !cliente.telefone?.trim()) {
						throw new BaseError<ApplicationErrors>('CONTATO_NAO_INFORMADO')
					}
					jornada.contaCriada()
				}
				await this.jornadas.save(jornada, tx)
			}
			// nunca o nome nem o telefone: o cadastro guarda, a auditoria diz só que a conta nasceu
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId,
				dados: { repetida },
			})
			// a tela de toda resposta do app (task 119, D-2): o repetido não grava, e o cadastro sem contato segue sem ele
			return { estado: jornada.estado, telaAtual: telaNoApp(jornada, this.provaDeVida.configurado, cliente) }
		})
	}
}
