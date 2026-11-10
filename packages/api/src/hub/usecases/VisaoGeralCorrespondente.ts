// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ACOES_DA_VISAO_GERAL, LeiturasDoHub, SITUACOES_DO_CORRESPONDENTE } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { correspondenteDe } from './recorte'

export const VisaoGeralCorrespondenteInputSchema = z.object({
	/** O seletor "Todos os empreendimentos" (task 20). */
	empreendimentoId: z.uuid().optional(),
})

export const VisaoGeralCorrespondenteOutputSchema = z.object({
	empreendimentos: z.array(z.object({ id: z.string(), nome: z.string() })),
	indicadores: z.object({
		esperamVoce: z.object({ analisar: z.number(), simular: z.number(), enviar: z.number() }),
		emAnalise: z.object({ total: z.number(), maisAntigoDesdeEm: z.date().nullable() }),
		pendencias: z.object({ total: z.number(), paradasHaMaisDe3Dias: z.number() }),
	}),
	total: z.number(),
	processos: z.array(
		z.object({
			id: z.string(),
			cliente: z.string(),
			unidade: z.string(),
			protocolo: z.string().nullable(),
			paradoDesdeEm: z.date(),
			etapa: z.string(),
			situacao: z.enum(SITUACOES_DO_CORRESPONDENTE),
			acao: z.enum(ACOES_DA_VISAO_GERAL),
		}),
	),
	/** Task 106.5 (C-E17): as pré-análises abertas com ele, com os documentos do onboarding aguardando. */
	preAnalises: z.array(
		z.object({
			clienteId: z.string(),
			cliente: z.string(),
			abertaEm: z.date(),
			aguardando: z.number(),
			documentos: z.array(
				z.object({
					id: z.string(),
					tipo: z.string(),
					situacao: z.enum(['AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO']),
				}),
			),
		}),
	),
})

/** C01 · Visão geral do correspondente: os processos abertos dele, o que espera ele primeiro. */
@injectable()
export class VisaoGeralCorrespondente extends Handler<
	typeof VisaoGeralCorrespondenteInputSchema,
	typeof VisaoGeralCorrespondenteOutputSchema
> {
	readonly name = 'hub_visao_geral_correspondente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRESPONDENTE] as const
	readonly inputSchema = VisaoGeralCorrespondenteInputSchema
	readonly outputSchema = VisaoGeralCorrespondenteOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.leituras.visaoGeralDoCorrespondente(
			this.relogio.agora(),
			correspondenteDe(ctx),
			input.empreendimentoId,
		)
	}
}
