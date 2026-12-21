import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AbrirLeadInputSchema = z.object({
	clienteId: z.uuid(),
})

export const AbrirLeadOutputSchema = z.object({
	leadId: z.string(),
})

/**
 * Abre o lead de um cliente que ainda não tem. Desde a task 60 todo cliente novo nasce com o lead (app,
 * cadastro manual, "Novo lead", captura); este é o caminho manual, do Hub, para o cliente de antes.
 *
 * É o caminho manual, do Hub. O bloqueio do bureau, antes da task 58, não passava por aqui: o
 * `AplicarResultadoDeCredito` abria o lead na mesma transação que travava a jornada. Aqui fica o
 * cliente do Hub sem jornada (o cadastro manual e o "Novo lead") e o cliente do Hub com a jornada
 * parada em `CPF_INFORMADO`, esperando uma consulta que, sem o Serasa no fluxo (task 58), não vem.
 */
@injectable()
export class AbrirLead extends Handler<typeof AbrirLeadInputSchema, typeof AbrirLeadOutputSchema> {
	readonly name = 'abrir_lead'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = AbrirLeadInputSchema
	readonly outputSchema = AbrirLeadOutputSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly clienteRepository: ClienteRepository,
		private readonly jornadaRepository: JornadaRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/**
			 * O lead nasce dentro da carteira: aqui o escopo é o do cliente, porque lead
			 * ainda não existe para ter escopo próprio. Cliente de outro corretor responde o
			 * mesmo que cliente inexistente, como em `ObterCliente`.
			 */
			const cliente = await this.clienteRepository.findByIdForUpdate(input.clienteId, transaction)
			if (!cliente || !alcanca(escopoDe(ctx.usuario!), cliente.corretorId?.value ?? null)) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
			}

			/**
			 * Lead vivo trava a negociação (`exigirCreditoLiberado`); a volta também vale: cliente que já
			 * negocia não ganha lead. A linha do cliente, travada acima, é o recurso comum dos dois
			 * caminhos (review do Codex na #151): uma negociação iniciando ao mesmo tempo espera este
			 * commit, ou este espera o dela e a vê aqui.
			 */
			if (await this.negociacoes.findAtivaDoCliente(input.clienteId, transaction)) {
				throw new BaseError<ApplicationErrors>('CLIENTE_EM_NEGOCIACAO')
			}

			/**
			 * Dois caminhos até o lead. Cliente do app: só quem foi bloqueado na simulação — quem avança
			 * sozinho no app não é lead. Cliente do cadastro manual (A14, `origem = HUB`): não tem
			 * jornada, e o lead é o acompanhamento dele no funil comercial (A14.3 · "Abrir um lead",
			 * decisão de 22/09). Se o cliente do Hub já começou a jornada, vale a regra do app — menos
			 * quando ela ficou em `CPF_INFORMADO`, sem consulta que a tire de lá (task 58).
			 */
			const jornada = await this.jornadaRepository.findByClienteId(input.clienteId, transaction)
			const doHubSemCredito =
				cliente.origem === 'HUB' && (!jornada || jornada.estado === EstadoJornada.CPF_INFORMADO)
			if (!doHubSemCredito && jornada?.estado !== EstadoJornada.BLOQUEADO_CORRETOR) {
				throw new BaseError<ApplicationErrors>('JORNADA_NAO_BLOQUEADA')
			}

			const existente = await this.leadRepository.findByClienteId(input.clienteId, transaction)
			if (existente) {
				throw new BaseError<ApplicationErrors>('LEAD_JA_ABERTO')
			}

			/**
			 * Mesma corrida do `IdentificarCliente`, com menos tráfego: duas chamadas podem
			 * passar juntas pela checagem acima. Quem perde recebe o lead que já está lá, e
			 * o id diferente é como se sabe que foi o outro que abriu.
			 */
			const lead = Lead.create({ clienteId: input.clienteId })
			const persistido = await this.leadRepository.insertOrFind(lead, transaction)
			if (persistido.id.value !== lead.id.value) {
				throw new BaseError<ApplicationErrors>('LEAD_JA_ABERTO')
			}

			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: input.clienteId,
				dados: { estado: lead.estado },
			})

			return { leadId: lead.id.value }
		})
	}
}
