// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ABAS_DA_EQUIPE, ACOES_DA_EQUIPE, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EquipeComCargaInputSchema = z.object({ aba: z.enum(ABAS_DA_EQUIPE).optional() })

export const EquipeComCargaOutputSchema = z.object({
	indicadores: z.object({
		corretoresAtivos: z.number(),
		corretoresSemLeadNaSemana: z.number(),
		correspondentesAtivos: z.number(),
		cargaMediaDoCorrespondente: z.number(),
		convitesPendentes: z.number(),
		conviteMaisAntigoEm: z.date().nullable(),
	}),
	contagem: z.object({
		TODOS: z.number(),
		CORRETORES: z.number(),
		CORRESPONDENTES: z.number(),
		ADMINISTRADORES: z.number(),
		FINANCEIRO: z.number(),
		DESATIVADOS: z.number(),
	}),
	pessoas: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			email: z.string(),
			papel: z.string(),
			carga: z.number().nullable(),
			ultimaAtividadeEm: z.date().nullable(),
			/** Com DDD, só dígitos, para o WhatsApp (task 92); nulo sem número. */
			whatsapp: z.string().nullable(),
			situacao: z.enum(['ATIVO', 'SOBRECARREGADO', 'DESATIVADO', 'CONVITE_PENDENTE']),
			acoes: z.array(z.enum(ACOES_DA_EQUIPE)),
		}),
	),
})

/** A11 · Equipe: perfil, carga e situação do acesso. */
@injectable()
export class EquipeComCarga extends Handler<
	typeof EquipeComCargaInputSchema,
	typeof EquipeComCargaOutputSchema
> {
	readonly name = 'hub_equipe_com_carga'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = EquipeComCargaInputSchema
	readonly outputSchema = EquipeComCargaOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		return this.leituras.equipe(this.relogio.agora(), input.aba)
	}
}
