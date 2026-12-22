import { FinanceiroOutput } from '@financeiro/usecases/schemas'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ACOES_DO_PROCESSO, ETAPAS_DO_PROCESSO, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { AnotacaoLidaSchema, AssinaturaLidaSchema, CreditoLidoSchema } from './DetalheDaNegociacao'
import { DestinosDoForcarSchema } from './forcar'
import { correspondenteDe } from './recorte'

const SITUACAO_DE_DOCUMENTO = z.enum(['AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO'])

export const ProcessoDoCorrespondenteInputSchema = z.object({ id: z.uuid() })

export const ProcessoDoCorrespondenteOutputSchema = z.object({
	processo: z.object({
		id: z.string(),
		cliente: z.string(),
		protocolo: z.string().nullable(),
		etapa: z.string(),
		naEtapaDesdeEm: z.date(),
		unidade: z.string(),
		corretor: z.string(),
		/** Com DDD, só dígitos, para o WhatsApp (task 92); nulos sem número. */
		clienteWhatsapp: z.string().nullable(),
		corretorWhatsapp: z.string().nullable(),
	}),
	contagem: z.object({ documentos: z.number(), simulacoes: z.number(), retornos: z.number() }),
	etapas: z.array(
		z.object({
			etapa: z.enum(ETAPAS_DO_PROCESSO),
			estado: z.enum(['feito', 'atual', 'futuro']),
			em: z.date().nullable(),
			/** Pulada pela gerente no "Avançar para…" (21/12): feita por fora, registrada por ela. */
			porFora: z.boolean().optional(),
		}),
	),
	complemento: z.object({
		documentos: z.object({ quantidade: z.number(), ultimoAnexadoPor: z.string().nullable() }),
		simulacao: z.object({ parcelaEstimada: z.string() }).nullable(),
		/** `banco` e `bancoNome` (task 33): para onde a documentação foi; nulos antes do envio. */
		envio: z.object({
			protocolo: z.string().nullable(),
			enviadoEm: z.date().nullable(),
			banco: z.string().nullable(),
			bancoNome: z.string().nullable(),
		}),
		analise: z.object({ desdeEm: z.date().nullable(), ultimoRetornoEm: z.date().nullable() }),
		/** A análise de crédito registrada (task 65). */
		credito: CreditoLidoSchema.nullable(),
		/** Os marcos da etapa de assinatura (task 03). */
		assinatura: AssinaturaLidaSchema,
	}),
	acoes: z.array(z.enum(ACOES_DO_PROCESSO)),
	/** Só na leitura da gerente (21/12): os destinos do "Avançar para…" e do "Voltar para…". */
	forcar: DestinosDoForcarSchema.optional(),
	/**
	 * Só para a gerente: o correspondente da negociação (nulo no processo que ela abriu sem um) e os ativos a quem ela
	 * pode atribuir o processo (revisão da #441: o processo sem correspondente não tinha tela para ganhar um).
	 */
	correspondente: z.object({ id: z.string(), nome: z.string() }).nullable().optional(),
	correspondentes: z.array(z.object({ id: z.string(), nome: z.string() })).optional(),
	limiteDeArquivoMb: z.number(),
	simulacoes: z.array(
		z.object({
			id: z.string(),
			registradaEm: z.date(),
			registradaPor: z.string(),
			valorUnidade: z.string(),
			rendaConsiderada: z.string(),
			entrada: z.string(),
			subsidio: z.string(),
			valorFinanciado: z.string(),
			prazoMeses: z.number(),
			parcelaEstimada: z.string(),
			vigente: z.boolean(),
		}),
	),
	retornos: z.array(
		z.object({
			id: z.string(),
			tipo: z.enum(['CONFORMIDADE', 'INCONFORMIDADE']),
			abrePendencia: z.boolean(),
			descricao: z.string(),
			recebidoEm: z.date(),
			resolvidoEm: z.date().nullable(),
		}),
	),
	documentos: z.array(
		z.object({
			id: z.string(),
			tipo: z.string(),
			situacao: SITUACAO_DE_DOCUMENTO,
			enviadoEm: z.date(),
			/** O nome do documento personalizado (task 89), no lugar do tipo; nulo nos outros. */
			nome: z.string().nullable(),
		}),
	),
	/** Os pedidos de documento personalizado ainda sem arquivo (task 89). */
	pedidos: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			descricao: z.string(),
			pedidoEm: z.date(),
			pedidoPor: z.string().nullable(),
			/** Task 97: quem lê pediu, e ninguém anexou nada (nem um envio parado). */
			podeCancelar: z.boolean(),
		}),
	),
	/** Se a C02 oferece "Pedir documento": só com a negociação viva (task 89). */
	podePedirDocumento: z.boolean(),
	/** A negociação do processo: o "Adicionar etapa" escreve nela (task 67). */
	negociacaoId: z.string(),
	/** A negociação ativa; encerrada, a C02 não oferece anotar. */
	podeAnotar: z.boolean(),
	anotacoes: z.array(AnotacaoLidaSchema),
	/** O financeiro que este processo abriu na conformidade (task 68); o correspondente só lê. */
	financeiro: FinanceiroOutput.nullable(),
})

/**
 * C02 · Processo, visto pelo correspondente — serve também a C04 (simulação) e a C05 (retorno).
 * Processo de outro correspondente é 404: dizer "não é seu" já contaria que o cliente existe.
 * Desde a task 92 (reunião de 08/10) o WhatsApp do cliente e o do corretor saem daqui: o contato
 * rápido vale em toda tela. Antes, o contato com o cliente era só pelo corretor.
 */
@injectable()
export class ProcessoDoCorrespondente extends Handler<
	typeof ProcessoDoCorrespondenteInputSchema,
	typeof ProcessoDoCorrespondenteOutputSchema
> {
	readonly name = 'hub_processo_do_correspondente'
	readonly auditoria = 'somente-leitura'
	/** A gerente lê a C02 de qualquer processo desde o "fazer no lugar" (pedido da Jhulyenne, 21/12). */
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = ProcessoDoCorrespondenteInputSchema
	readonly outputSchema = ProcessoDoCorrespondenteOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const leitor = correspondenteDe(ctx)
		const processo = await this.leituras.processoDoCorrespondente(
			input.id,
			ctx.usuario?.papel === Papel.GERENTE ? null : leitor,
			leitor,
		)
		if (!processo) throw new BaseError('PROCESSO_NAO_ENCONTRADO', { id: input.id })
		return processo
	}
}
