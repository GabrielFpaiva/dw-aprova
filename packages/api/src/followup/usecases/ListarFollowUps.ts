import { MotivoDoFollowUp } from '@followup/enums'
import { diaNoNegocio } from '@followup/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeiturasDoFollowUp } from '@followup/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const SITUACOES_DO_FOLLOW_UP = ['ATRASADO', 'HOJE', 'AGENDADO'] as const

export const ListarFollowUpsInputSchema = z.object({})

export const ListarFollowUpsOutputSchema = z.object({
	itens: z.array(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			cliente: z.string().nullable(),
			/** O WhatsApp inteiro: a lista é de quem precisa ligar. */
			telefone: z.string().nullable(),
			motivo: z.enum(MotivoDoFollowUp),
			condicao: z.string().nullable(),
			proximoContatoEm: z.string(),
			/** Pelo dia de hoje em Fortaleza, no relógio da aplicação, na hora da leitura. */
			situacao: z.enum(SITUACOES_DO_FOLLOW_UP),
			contatos: z.number(),
			ultimoContatoEm: z.date().nullable(),
			/** O corretor do follow-up; null quando nenhum está ativo e o follow-up é do Gerente. */
			corretor: z.object({ id: z.string(), nome: z.string() }).nullable(),
			/** O nome pode levar à B16/A04: o Gerente abre qualquer cliente, o corretor só os da carteira. */
			daCarteira: z.boolean(),
		}),
	),
	/** Da mesma consulta da lista, sem o corte de linhas. */
	contagem: z.object({ total: z.number(), hoje: z.number(), atrasados: z.number() }),
})

/**
 * O follow-up mensal (task 71): os clientes que esperam o contato de volta. O corretor vê os dele — pela
 * regra da decisão 4 (`DONO_DO_FOLLOW_UP`), o que inclui o cliente de origem dele que hoje está em
 * outra carteira —; o Gerente, todos, com o corretor de cada um. O retomado e o encerrado não aparecem.
 */
@injectable()
export class ListarFollowUps extends Handler<
	typeof ListarFollowUpsInputSchema,
	typeof ListarFollowUpsOutputSchema
> {
	readonly name = 'listar_follow_ups'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = ListarFollowUpsInputSchema
	readonly outputSchema = ListarFollowUpsOutputSchema

	constructor(
		private readonly leituras: LeiturasDoFollowUp,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		const doCorretor = quem.papel === Papel.CORRETOR
		const hoje = diaNoNegocio(this.relogio.agora())
		const { itens, contagem } = await this.leituras.listar({ donoId: doCorretor ? quem.id : null }, hoje)
		return {
			itens: itens.map(({ responsavelId, ...item }) => ({
				...item,
				situacao:
					item.proximoContatoEm < hoje ? 'ATRASADO' : item.proximoContatoEm === hoje ? 'HOJE' : 'AGENDADO',
				daCarteira: !doCorretor || responsavelId === quem.id,
			})),
			contagem,
		}
	}
}
