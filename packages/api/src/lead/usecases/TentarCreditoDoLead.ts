import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultarCredito } from '@credito/usecases'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarResultadoDeCredito } from '@jornada/usecases'
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
import { analisarCredito } from '@lead/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider } from '@shared/credito'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const TentarCreditoDoLeadInputSchema = z.object({ id: z.uuid() })

export const TentarCreditoDoLeadOutputSchema = z.object({
	credito: z.enum(['LIBERADO', 'BLOQUEADO', 'PENDENTE']),
})

/**
 * O "Tentar de novo" da B02 (task 18): o único disparo manual da análise de crédito do lead, para a
 * consulta que ficou sem resposta no cadastro (jornada em `CPF_INFORMADO`). Repete o caminho do
 * cadastro (`analisarCredito`) com as regras da consulta: dentro do intervalo entre tentativas o
 * bureau não é chamado de novo, e esgotado o teto a consulta não volta ao bureau (a B02 oferece a
 * liberação manual no lugar).
 *
 * A autorização foi declarada no cadastro, e a tentativa segue sob ela (`consentimento`), agora com
 * quem clicou como autor da consulta.
 *
 * `somente-leitura` como o `AvaliarCreditoDaJornada`: quem grava e audita são a consulta e o
 * resultado, cada um com o seu evento.
 */
@injectable()
export class TentarCreditoDoLead extends Handler<
	typeof TentarCreditoDoLeadInputSchema,
	typeof TentarCreditoDoLeadOutputSchema
> {
	readonly name = 'tentar_credito_do_lead'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = TentarCreditoDoLeadInputSchema
	readonly outputSchema = TentarCreditoDoLeadOutputSchema

	constructor(
		private readonly leads: LeadRepository,
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly consultarCredito: ConsultarCredito,
		private readonly aplicarResultado: AplicarResultadoDeCredito,
		private readonly bureau: ConsultaCreditoProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// Lead de outra carteira responde como o que não existe, como nas outras ações da fila.
		const lead = await this.leads.findByIdNoEscopo(input.id)
		const cliente = lead ? await this.clientes.findById(lead.clienteId.value) : null
		if (!lead || !cliente || !this.alcanca(cliente.corretorId?.value ?? null, ctx)) {
			throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
		}
		if (!this.bureau.configurado) throw new BaseError<ApplicationErrors>('BUREAU_NAO_CONFIGURADO')

		const jornada = await this.jornadas.findByClienteId(cliente.id.value)
		const vivo = lead.estado !== EstadoLead.RECUPERADO && lead.estado !== EstadoLead.SEM_POSSIBILIDADE
		if (!vivo || jornada?.estado !== EstadoJornada.CPF_INFORMADO) {
			throw new BaseError<ApplicationErrors>('CONSULTA_NAO_PENDENTE')
		}

		const credito = await analisarCredito(
			this.consultarCredito,
			this.aplicarResultado,
			{ cpf: cliente.cpf.value, clienteId: cliente.id.value, consentimento: true },
			ctx,
		)
		return { credito }
	}

	private alcanca(corretorId: string | null, ctx: ExecutionContext): boolean {
		const escopo = escopoDe(ctx.usuario!)
		return escopo.tipo === 'CARTEIRA' && corretorId === escopo.corretorId
	}
}
