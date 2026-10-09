// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ESTADOS_DO_INTERESSE, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const InteressesDoCorretorInputSchema = z.object({
	/** "Ver encerrados": troca a lista ativa pelos convertidos e não selecionados. */
	encerrados: z.coerce.boolean().optional(),
	/** O seletor "Todos os empreendimentos" (task 20). */
	empreendimentoId: z.uuid().optional(),
})

export const InteressesDoCorretorOutputSchema = z.object({
	novos: z.number(),
	/** As opções do seletor: os empreendimentos da fila dele, sem o recorte do filtro. */
	empreendimentos: z.array(z.object({ id: z.string(), nome: z.string() })),
	interesses: z.array(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			cliente: z.string(),
			unidade: z.string(),
			/** Task 93: sem unidade, a preferência de andar e o valor do empreendimento. */
			unidadeId: z.string().nullable(),
			preferenciaAndar: z.string().nullable(),
			metragem: z.string().nullable(),
			valor: z.string().nullable(),
			desdeEm: z.date(),
			estado: z.enum(ESTADOS_DO_INTERESSE),
			visita: z
				.object({
					id: z.string(),
					inicioEm: z.date(),
					fimEm: z.date(),
					local: z.string(),
				})
				.nullable(),
		}),
	),
})

/**
 * B05 · Corretor — interesses. A fila do atendimento comercial: quem manifestou interesse, há
 * quanto tempo, e a visita viva quando existe. Marcar interesse não bloqueia unidade — quem
 * bloqueia é `IniciarNegociacao`, e é por isso que a tela repete isso em cima da lista.
 */
@injectable()
export class InteressesDoCorretor extends Handler<
	typeof InteressesDoCorretorInputSchema,
	typeof InteressesDoCorretorOutputSchema
> {
	readonly name = 'hub_interesses_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = InteressesDoCorretorInputSchema
	readonly outputSchema = InteressesDoCorretorOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.leituras.interessesDoCorretor(ctx.usuario!.id, input.encerrados, input.empreendimentoId)
	}
}
