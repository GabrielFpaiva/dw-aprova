// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ESTADOS_DA_FILA_DO_CORRETOR, LeiturasDoHub, ORDENS_DA_FILA } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { PaginaInput, PaginaOutput } from './pagina'

export const LeadsDoCorretorInputSchema = z.object({
	estado: z.enum(ESTADOS_DA_FILA_DO_CORRETOR).optional(),
	/** Task 121: trecho do nome ou dígitos do CPF. Recorta só a lista, como a aba. */
	busca: z.string().trim().max(100).optional(),
	/** Task 130.7: só este lead, se está na fila dele. A folha do celular confere por aqui como o envio acabou. */
	lead: z.uuid().optional().catch(undefined),
	/** Task 121: 10 por página; sem ela, a primeira. */
	pagina: PaginaInput,
	/**
	 * O botão "Mais recentes / Mais antigos" (17/11): pela entrada do lead. Sem ela, a de antes (o mais parado
	 * primeiro). Uma ordem que esta API não conhece é ignorada, e não um 400 que derruba a B02.
	 */
	ordem: z.enum(ORDENS_DA_FILA).optional().catch(undefined),
})

const contagem = z.object({
	TODOS: z.number(),
	...Object.fromEntries(ESTADOS_DA_FILA_DO_CORRETOR.map(e => [e, z.number()])),
} as Record<'TODOS' | (typeof ESTADOS_DA_FILA_DO_CORRETOR)[number], z.ZodNumber>)

export const LeadsDoCorretorOutputSchema = z.object({
	contagem,
	/** A ordem aplicada (nula sem ordem): é pela presença do campo que o site sabe que a API ordena. */
	ordem: z.enum(ORDENS_DA_FILA).nullable(),
	/** Task 121: o total é o da aba e da busca, não o `contagem.TODOS`. */
	pagina: PaginaOutput,
	leads: z.array(
		z.object({
			id: z.string(),
			/** Nulo no lead da captura de que ele é responsável (task 63): não há cliente para abrir. */
			clienteId: z.string().nullable(),
			cliente: z.string(),
			/** Mascarado; vazio no lead da captura (o site de antes faz `cpf.replace`: `null` o quebrava). */
			cpf: z.string(),
			/** O WhatsApp do lead da captura, para o contato; nulo no lead com cliente. */
			telefone: z.string().nullable(),
			motivoDoBloqueio: z.string().nullable(),
			esperandoDesdeEm: z.date(),
			estado: z.enum(ESTADOS_DA_FILA_DO_CORRETOR),
			origem: z.string().nullable(),
			observacao: z.string().nullable(),
			podeLiberar: z.boolean(),
			podeEncerrar: z.boolean(),
			proximoContato: z.enum(ESTADOS_DA_FILA_DO_CORRETOR).nullable(),
		}),
	),
	/**
	 * O relógio desta leitura (review da #189): a tela conta o prazo dos envios a partir dele, e não do relógio
	 * do aparelho, que pode estar adiantado ou atrasado.
	 */
	agora: z.date(),
	/** Os envios do Gerente esperando o aceite dele (task 63), o que vence primeiro no topo. */
	enviados: z.array(
		z.object({
			envioId: z.string(),
			leadId: z.string(),
			cliente: z.string(),
			origem: z.string().nullable(),
			enviadoPor: z.string(),
			expiraEm: z.date(),
			/** O que a pessoa procura e o anúncio (task 130.7): a folha do celular mostra antes do aceite. */
			procura: z.string().nullable(),
			anuncio: z.string().nullable(),
		}),
	),
})

/**
 * B02 · Corretor — meus leads: a fila da carteira dele. É a A02 sem os indicadores da operação
 * inteira e com a aba `SEM_POSSIBILIDADE`, que o corretor usa para reabrir o que ele encerrou. Desde a
 * task 63 traz também os envios do Gerente que esperam o aceite dele.
 */
@injectable()
export class LeadsDoCorretor extends Handler<
	typeof LeadsDoCorretorInputSchema,
	typeof LeadsDoCorretorOutputSchema
> {
	readonly name = 'hub_leads_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = LeadsDoCorretorInputSchema
	readonly outputSchema = LeadsDoCorretorOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()
		return {
			...(await this.leituras.leadsDoCorretor(agora, ctx.usuario!.id, input.estado, {
				busca: input.busca,
				lead: input.lead,
				pagina: input.pagina,
				ordem: input.ordem,
			})),
			ordem: input.ordem ?? null,
			agora,
		}
	}
}
