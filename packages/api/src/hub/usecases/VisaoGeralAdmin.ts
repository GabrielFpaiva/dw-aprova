// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const VisaoGeralAdminInputSchema = z.object({})

export const VisaoGeralAdminOutputSchema = z.object({
	negociacoesAtivas: z.object({ total: z.number(), iniciadasNaSemana: z.number() }),
	/** Contrato assinado no mês civil, pela trilha de auditoria. Meta não existe — ver a spec. */
	vendas: z.object({ noMes: z.number(), noMesAnterior: z.number() }),
	decisoes: z.array(
		z.object({
			id: z.string(),
			negociacaoId: z.string(),
			tipo: z.enum(['TROCA_DE_UNIDADE', 'CANCELAMENTO']),
			cliente: z.string(),
			unidadeAtual: z.string(),
			unidadeNova: z.string().nullable(),
			motivo: z.string(),
			solicitante: z.string(),
			criadaEm: z.date(),
		}),
	),
})

/** A01 · Visão geral do administrador. */
@injectable()
export class VisaoGeralAdmin extends Handler<
	typeof VisaoGeralAdminInputSchema,
	typeof VisaoGeralAdminOutputSchema
> {
	readonly name = 'hub_visao_geral_admin'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = VisaoGeralAdminInputSchema
	readonly outputSchema = VisaoGeralAdminOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(): Promise<this['output']> {
		return this.leituras.visaoGeral(this.relogio.agora())
	}
}
