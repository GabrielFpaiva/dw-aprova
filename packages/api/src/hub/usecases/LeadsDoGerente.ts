// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import {
	ESTADOS_DA_FILA,
	ESTADOS_DA_FILA_DO_CORRETOR,
	FILTROS_DE_ATRIBUICAO,
	FILTROS_DE_CREDITO_DO_LEAD,
	FILTROS_DE_ORIGEM,
	FILTROS_DE_PRAZO,
	FILTROS_DE_TRIAGEM,
	LeiturasDoHub,
	ORDENS_DA_FILA,
	SITUACOES_DO_ENVIO_NA_FILA,
} from '@hub/repositories'
import { TriagemDoLead } from '@lead/enums'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { DestinosDoForcarSchema } from './forcar'
import { PaginaInput, PaginaOutput } from './pagina'

export const LeadsDoGerenteInputSchema = z.object({
	estado: z.enum(ESTADOS_DA_FILA).optional(),
	/** O corretor dono da carteira: recorta a lista, a contagem e os indicadores. */
	corretor: z.uuid().optional(),
	/** Trecho do nome ou dígitos do CPF. */
	busca: z.string().trim().max(100).optional(),
	/**
	 * Task 72: o resultado da triagem, `NAO_TRIADO` ou `DELEGADA`; e `SEM_CORRETOR` ou `AGUARDANDO_ACEITE`.
	 * Um valor que esta API não conhece (o de um site mais novo, que sobe antes) é ignorado, e não um 400
	 * que derruba a A02: a fila vem sem aquele recorte.
	 */
	triagem: z.enum(FILTROS_DE_TRIAGEM).optional().catch(undefined),
	atribuicao: z.enum(FILTROS_DE_ATRIBUICAO).optional().catch(undefined),
	/** Task 76: a origem do lead (ou `SEM_ORIGEM`) e o resultado da última análise de crédito do cliente. */
	origem: z.enum(FILTROS_DE_ORIGEM).optional().catch(undefined),
	credito: z.enum(FILTROS_DE_CREDITO_DO_LEAD).optional().catch(undefined),
	/**
	 * Task 95: a ordem da lista. Sem ela, a de sempre (prazo); `RECENTES`, o lead que entrou por último
	 * primeiro; `ANTIGOS` (17/11), o que entrou primeiro. Uma ordem que esta API não conhece é ignorada, como os filtros.
	 */
	ordem: z.enum(ORDENS_DA_FILA).optional().catch(undefined),
	/**
	 * 125-D: a aba "Vencendo o prazo", em parâmetro separado do `estado` (que, com ele, é ignorado). Um valor que
	 * esta API não conhece é ignorado, como os filtros de cima.
	 */
	prazo: z.enum(FILTROS_DE_PRAZO).optional().catch(undefined),
	/** Task 121: 10 por página; sem ela, a primeira. */
	pagina: PaginaInput,
})

const contagem = z.object({
	TODOS: z.number(),
	...Object.fromEntries(ESTADOS_DA_FILA.map(e => [e, z.number()])),
} as Record<'TODOS' | (typeof ESTADOS_DA_FILA)[number], z.ZodNumber>)

export const EnvioNaFilaSchema = z.object({
	situacao: z.enum(SITUACOES_DO_ENVIO_NA_FILA),
	corretor: z.string(),
	expiraEm: z.date(),
	/** O envio da distribuição automática (21/12): a tentativa e de quantas; nulo no da gerente. */
	distribuicao: z.object({ tentativa: z.number(), de: z.number() }).nullable(),
})

export const LeadsDoGerenteOutputSchema = z.object({
	indicadores: z.object({
		naFila: z.number(),
		novosNaSemana: z.number(),
		contatoPendente: z.number(),
		vencendoOPrazo: z.number(),
		recuperadosNoMes: z.number(),
		recuperadosSobreContatados: z.number(),
	}),
	prazoDeContatoDias: z.number(),
	contagem,
	/** Task 121: o total é o do recorte da lista (aba, busca e filtros), não o `contagem.TODOS`. */
	pagina: PaginaOutput,
	corretores: z.array(z.object({ id: z.string(), nome: z.string() })),
	/** Para quem delegar a triagem (task 62): os correspondentes ativos. */
	correspondentes: z.array(z.object({ id: z.string(), nome: z.string() })),
	leads: z.array(
		z.object({
			id: z.string(),
			/** Nulo no lead da captura (task 60), que chega antes do CPF: não há cliente para abrir. */
			clienteId: z.string().nullable(),
			cliente: z.string(),
			/** Mascarado; nulo no lead da captura. */
			cpf: z.string().nullable(),
			/**
			 * O CPF inteiro, para o diálogo de triagem (alterações de 06/10): só enquanto a triagem está aberta
			 * (sem triagem, "limpável" ou "outro"); encerrada, ou no lead da captura, vem nulo.
			 */
			cpfParaTriar: z.string().nullable(),
			corretor: z.string().nullable(),
			/** O id do responsável (task 63): a escolha do "Enviar" não o oferece. */
			corretorId: z.string().nullable(),
			motivoDoBloqueio: z.null(),
			esperandoDesdeEm: z.date(),
			estado: z.enum(ESTADOS_DA_FILA),
			vencendoOPrazo: z.boolean(),
			origem: z.string().nullable(),
			/** O último envio ao corretor que não foi aceito (task 63), pelo relógio da leitura. */
			envio: EnvioNaFilaSchema.nullable(),
			/** Sem envio aguardando: a A02 oferece "Enviar"/"Redistribuir". */
			podeEnviar: z.boolean(),
			/** O que a gerente faz no lugar do corretor (21/12), pela régua da B02. */
			proximoContato: z.enum(ESTADOS_DA_FILA_DO_CORRETOR).nullable(),
			podeEncerrar: z.boolean(),
			podeLiberar: z.boolean(),
			/** Os destinos do "Avançar para…" e do "Voltar para…" do lead (21/12). */
			forcar: DestinosDoForcarSchema,
			/** A etapa de agora veio do "Avançar para…" da gerente: feita por fora, registrada por ela. */
			porFora: z.boolean(),
			/** O lead da captura sem envio aguardando: o "Vincular ao cliente" (task 75). */
			podeVincular: z.boolean(),
			/** Só no lead da captura: o cliente com o mesmo WhatsApp, sugestão para o vínculo (task 75). */
			mesmoWhatsApp: z.object({ clienteId: z.string(), nome: z.string() }).nullable(),
			/** O WhatsApp, só dígitos (task 62): o do cliente, ou o que a pessoa deixou na captura. */
			telefone: z.string().nullable(),
			/** A triagem (task 62, decisão 5); nula enquanto ninguém triou. */
			triagem: z.enum(TriagemDoLead).nullable(),
			triagemDescricao: z.string().nullable(),
			/** Com quem a triagem está; nulo quando está com o Gerente. */
			triagemDelegadaA: z.object({ id: z.string(), nome: z.string() }).nullable(),
		}),
	),
	/** Os corretores ativos e as outras gerentes ativas (task 118), para a busca do "Enviar lead" (task 63). O CRECI entra com a task 64. */
	paraEnviar: z.array(z.object({ id: z.string(), nome: z.string(), email: z.string() })),
	/** A gerente que pede (task 118), quando ativa; fora do `paraEnviar`, que tem os corretores e as outras gerentes. */
	voce: z.object({ id: z.string(), nome: z.string(), email: z.string() }).nullable(),
	/** O prazo de cada envio esperando o aceite dela (task 118), o que vence primeiro antes: a A02 diz onde aceitar. */
	enviosParaVoce: z.array(z.date()),
	/** O relógio desta leitura (review da #189): a tela conta o prazo do envio a partir dele, não do aparelho. */
	agora: z.date(),
	/**
	 * Os recortes da task 72 que esta leitura aplicou (o desconhecido, ignorado, vem nulo). É por ele que o
	 * site sabe que a API já filtra: sem o campo (a API de antes), a tela não oferece os filtros, que ela
	 * ignoraria calada — a lista sairia inteira com o filtro à vista.
	 */
	recorte: z.object({
		triagem: z.enum(FILTROS_DE_TRIAGEM).nullable(),
		atribuicao: z.enum(FILTROS_DE_ATRIBUICAO).nullable(),
		origem: z.enum(FILTROS_DE_ORIGEM).nullable(),
		credito: z.enum(FILTROS_DE_CREDITO_DO_LEAD).nullable(),
		/** Task 95: a ordem aplicada; é pela presença do campo que o site sabe que a API ordena. */
		ordem: z.enum(ORDENS_DA_FILA).nullable(),
		/**
		 * 125-D: o prazo aplicado. É pela **chave** (`'prazo' in recorte`, nula quando não há recorte) que o site sabe
		 * que a API recorta a aba; a API de antes manda o `recorte` só com as cinco de cima.
		 */
		prazo: z.enum(FILTROS_DE_PRAZO).nullable(),
	}),
})

/**
 * A02 · Leads para recuperar, na visão do Gerente (task 53): a fila de leads da imobiliária inteira, com
 * os vencendo o prazo de contato no topo. Registrar contato e liberar são do corretor, na B02; a triagem
 * (task 62) é do Gerente, pelas rotas do lead (`PUT /leads/:id/triagem` e a delegação); o Gerente também
 * envia o lead a um corretor (task 63, `EnviarLead`), e a linha diz como está o envio.
 */
@injectable()
export class LeadsDoGerente extends Handler<
	typeof LeadsDoGerenteInputSchema,
	typeof LeadsDoGerenteOutputSchema
> {
	readonly name = 'hub_leads_do_gerente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = LeadsDoGerenteInputSchema
	readonly outputSchema = LeadsDoGerenteOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()
		const lidos = await this.leituras.leadsDoGerente(
			agora,
			{
				estado: input.estado,
				corretorId: input.corretor,
				busca: input.busca,
				triagem: input.triagem,
				atribuicao: input.atribuicao,
				origem: input.origem,
				credito: input.credito,
				ordem: input.ordem,
				prazo: input.prazo,
				pagina: input.pagina,
			},
			ctx.usuario!.id,
		)
		return {
			...lidos,
			agora,
			recorte: {
				triagem: input.triagem ?? null,
				atribuicao: input.atribuicao ?? null,
				origem: input.origem ?? null,
				credito: input.credito ?? null,
				ordem: input.ordem ?? null,
				prazo: input.prazo ?? null,
			},
		}
	}
}
