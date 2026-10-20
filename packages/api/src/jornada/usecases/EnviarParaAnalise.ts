// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { primeiraLevaDoApp } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EnviarParaAnaliseInputSchema = z.object({})
export const EnviarParaAnaliseOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
})

/**
 * O "Mandar para a análise" da 05F (task 29, frente 4). Confere os contracheques pela contagem da jornada e o
 * comprovante pela primeira leva do app (`primeiraLevaDoApp`, a régua de `exigencias`). Repetido em `EM_ANALISE`
 * (toque duplo, recarga) devolve o estado sem erro (Review Focus 5) e audita a repetição.
 *
 * Travas: o cliente (`FOR NO KEY UPDATE`) e depois a jornada, na ordem do `InformarRenda` e da revisão (J2): a renda
 * lida aqui é a de agora, e a troca de renda de outra aba espera.
 */
@injectable()
export class EnviarParaAnalise extends Handler<
	typeof EnviarParaAnaliseInputSchema,
	typeof EnviarParaAnaliseOutputSchema
> {
	readonly name = 'enviar_para_analise'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = EnviarParaAnaliseInputSchema
	readonly outputSchema = EnviarParaAnaliseOutputSchema

	constructor(
		private readonly jornadas: JornadaRepository,
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
	) {
		super()
	}

	protected handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			await this.clientes.travarSemChave(clienteId, tx)
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			if (!jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			const repetida = jornada.estado === EstadoJornada.EM_ANALISE
			if (!repetida) {
				const renda = (await this.clientes.findById(clienteId, tx))?.renda?.tipo ?? null
				const leva = primeiraLevaDoApp(await this.documentos.findDoCliente(clienteId, tx), renda)
				jornada.enviarParaAnalise(renda, leva.comprovanteEnviado, leva.rendaCompleta)
				await this.jornadas.save(jornada, tx)
			}
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId,
				dados: { repetida },
			})
			return { estado: jornada.estado, telaAtual: jornada.telaAtual() }
		})
	}
}
