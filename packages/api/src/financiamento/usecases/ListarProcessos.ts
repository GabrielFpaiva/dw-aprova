import { Papel } from '@shared/auth'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { EtapaProcesso } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { ProcessoOutput } from './schemas'

const Input = PaginaSchema.extend({
	etapa: z.enum(EtapaProcesso).optional(),
	correspondenteId: z.uuid().optional(),
})
const Output = z.object({ processos: z.array(ProcessoOutput) })
@injectable()
export class ListarProcessos extends Handler<typeof Input, typeof Output> {
	readonly name = 'listar_processos'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(private readonly processos: ProcessoCaixaRepository) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const processos = await this.processos.listar(
			{
				etapa: input.etapa,
				correspondenteId:
					ctx.usuario!.papel === Papel.CORRESPONDENTE ? ctx.usuario!.id : input.correspondenteId,
			},
			input,
			ctx.tx,
		)
		return { processos: processos.map(p => p.toProps()) }
	}
}
