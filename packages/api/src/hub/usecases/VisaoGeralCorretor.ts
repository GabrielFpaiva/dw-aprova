// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** As janelas do seletor de período da B01; sem ela, os últimos 30 dias, como o pen abre. */
export const PERIODOS_DA_VISAO_GERAL = ['7', '30', '90'] as const

export const VisaoGeralCorretorInputSchema = z.object({ dias: z.enum(PERIODOS_DA_VISAO_GERAL).optional() })

const ItemDaFilaSchema = z.object({
	tipo: z.enum([
		'LEAD_SEM_CONTATO',
		'INTERESSE_NOVO',
		'UNIDADE_ESCOLHIDA',
		'DOCUMENTO_DEVOLVIDO',
		'DOCUMENTO_PEDIDO',
		'VISITA_AMANHA',
		'VISITA_A_CONFIRMAR',
		'CLIENTE_NOVO',
		'FOLLOW_UP',
	]),
	clienteId: z.string(),
	cliente: z.string(),
	detalhe: z.string(),
	desdeEm: z.date(),
	href: z.string(),
})

export const VisaoGeralCorretorOutputSchema = z.object({
	clientes: z.object({ total: z.number(), novosNoPeriodo: z.number() }),
	negociacoes: z.object({ ativas: z.number(), aguardandoCaixa: z.number() }),
	precisaDeVoce: z.object({ total: z.number(), vencendoHoje: z.number() }),
	fila: z.array(ItemDaFilaSchema),
})

/**
 * B01 · Corretor — visão geral: três indicadores e a fila do dia, tudo recortado na carteira dele.
 *
 * O corretor não vê a fila da Caixa (a navbar dele não tem Financiamentos): o que aparece aqui é
 * quantas negociações esperam o correspondente, não o que ele poderia fazer nelas.
 */
@injectable()
export class VisaoGeralCorretor extends Handler<
	typeof VisaoGeralCorretorInputSchema,
	typeof VisaoGeralCorretorOutputSchema
> {
	readonly name = 'hub_visao_geral_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = VisaoGeralCorretorInputSchema
	readonly outputSchema = VisaoGeralCorretorOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.leituras.visaoGeralDoCorretor(this.relogio.agora(), ctx.usuario!.id, Number(input.dias ?? 30))
	}
}
