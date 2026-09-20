import { Papel } from '@shared/auth'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { RetornoCaixaRepository } from '../repositories'
import { RetornoOutput } from './schemas'

const Input = PaginaSchema
const Output = z.object({ pendencias: z.array(RetornoOutput) })
@injectable()
export class ListarPendencias extends Handler<typeof Input, typeof Output> {
	readonly name = 'listar_pendencias'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(private readonly retornos: RetornoCaixaRepository) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const pendencias = await this.retornos.listarExigenciasAbertasDoCorretor(
			ctx.usuario!.papel === Papel.CORRETOR ? ctx.usuario!.id : undefined,
			input,
			ctx.tx,
		)
		return { pendencias: pendencias.map(r => r.toProps()) }
	}
}
