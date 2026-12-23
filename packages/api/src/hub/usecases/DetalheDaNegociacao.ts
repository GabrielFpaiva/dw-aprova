import { FinanceiroOutput } from '@financeiro/usecases/schemas'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import {
	ACOES_DA_NEGOCIACAO_DO_GERENTE,
	LeiturasDoHub,
	PASSOS_DA_JORNADA,
	SITUACOES_DA_NEGOCIACAO,
} from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { etapaNegociacao, etapaProcesso } from '@shared/db/drizzle/schema'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { DestinosDoForcarSchema } from './forcar'

const NegociacaoLidaSchema = z.object({
	id: z.string(),
	clienteId: z.string(),
	cliente: z.string(),
	unidade: z.string(),
	corretor: z.string(),
	/** Nulo sem unidade e sem o valor do empreendimento informado (task 93). */
	valor: z.string().nullable(),
	atualizadoEm: z.date(),
	situacao: z.enum(SITUACOES_DA_NEGOCIACAO),
})

/** Uma etapa personalizada da linha do tempo (task 67); a C02 lê a mesma forma. */
export const AnotacaoLidaSchema = z.object({
	id: z.string(),
	texto: z.string(),
	em: z.date(),
	autor: z.string(),
	papel: z.string(),
})

/** A análise de crédito registrada (task 65); a C02 lê a mesma forma. */
export const CreditoLidoSchema = z.object({
	resultado: z.enum(['APROVADO_30', 'APROVADO_25', 'RECUSADO', 'CONDICIONADO']),
	condicao: z.string().nullable(),
	em: z.date(),
	por: z.string(),
	/** A descrição e o print da análise (task 96): o arquivo só sai pelo download, com evento. */
	descricao: z.string().nullable(),
	temPrint: z.boolean(),
})

/** Os marcos da etapa de assinatura (task 03), como `AssinaturaLida`. */
export const AssinaturaLidaSchema = z.object({
	aceiteEm: z.date().nullable(),
	formularioEm: z.date().nullable(),
	formularioPor: z.string().nullable(),
	entrevistaEm: z.date().nullable(),
	assinadoEm: z.date().nullable(),
	/** O corretor subiu o PDF assinado (task 88): o correspondente o baixa na C02. */
	assinadoComArquivo: z.boolean(),
	pedeEntrevista: z.boolean(),
})

export const DetalheDaNegociacaoInputSchema = z.object({ id: z.uuid() })

export const DetalheDaNegociacaoOutputSchema = z.object({
	negociacao: NegociacaoLidaSchema.extend({ iniciadaEm: z.date() }),
	jornada: z.array(
		z.object({
			passo: z.enum(PASSOS_DA_JORNADA),
			estado: z.enum(['feito', 'atual', 'futuro']),
			em: z.date().nullable(),
			detalhe: z.string().nullable(),
		}),
	),
	/** Task 93: sem unidade, a preferência de andar; os campos da unidade ficam nulos. */
	unidade: z.object({
		empreendimentoId: z.string(),
		empreendimento: z.string(),
		preferenciaAndar: z.string().nullable(),
		bloco: z.string().nullable(),
		numero: z.string().nullable(),
		andar: z.number().nullable(),
		quartos: z.number().nullable(),
		metragem: z.string().nullable(),
		desdeEm: z.date(),
	}),
	/** A etapa crua: a `situacao` derivada some sob um pedido antigo, e os botões dependem dela. */
	etapa: z.enum(etapaNegociacao.enumValues),
	financiamento: z
		.object({
			processoId: z.string(),
			correspondente: z.string().nullable(),
			/** Com DDD, só dígitos, para o WhatsApp (task 92); nulo sem número. */
			correspondenteWhatsapp: z.string().nullable(),
			etapa: z.enum(etapaProcesso.enumValues),
			/** O envio ao banco registrado (a data; o feito por fora pela gerente pode não ter protocolo, revisão da #441). */
			enviado: z.boolean(),
			parcelaEstimada: z.string().nullable(),
			entrada: z.string().nullable(),
			atualizadoEm: z.date(),
			/** A vigente; "Ver PDF" e "Baixar PDF" vão por `POST /simulacoes/:id/pdf`. */
			simulacao: z
				.object({
					id: z.string(),
					registradaEm: z.date(),
					dataSimulacao: z.string().nullable(),
					temPdf: z.boolean(),
				})
				.nullable(),
			inconformidade: z.object({ retornoId: z.string(), texto: z.string(), criadaEm: z.date() }).nullable(),
			/** A análise de crédito (task 65): o resultado que o corretor lê no painel. */
			credito: CreditoLidoSchema.nullable(),
			/** Os marcos da etapa de assinatura (task 03). */
			assinatura: AssinaturaLidaSchema,
		})
		.nullable(),
	/**
	 * Os tipos obrigatórios que faltam para a "documentação anexada"; vazio, pode sinalizar. Na assinatura, também
	 * a segunda leva e o `ESTADO_CIVIL` (task 105).
	 */
	documentacaoQueFalta: z.array(z.string()),
	/** Tudo o que falta é da segunda leva (review do Codex na #297): o próximo passo da B16 fala dela. */
	faltaSoASegundaLeva: z.boolean(),
	pendencia: z
		.object({
			documentoId: z.string(),
			criadaPor: z.string().nullable(),
			criadaEm: z.date(),
			texto: z.string(),
		})
		.nullable(),
	/** As anotações da linha do tempo (task 67), da mais antiga para a mais nova. */
	anotacoes: z.array(AnotacaoLidaSchema),
	/** O pós-conformidade (task 68) para o painel "Financeiro" (task 69); null antes da conformidade. */
	financeiro: FinanceiroOutput.nullable(),
})

/**
 * A venda congelada no contrato (task 70): o VGV e a comissão, em texto decimal com duas casas. A
 * comissão e o percentual são nulos quando a G05 não tinha percentual na assinatura.
 */
export const VendaLidaSchema = z.object({
	vgv: z.string(),
	contratoAssinadoEm: z.date(),
	comissaoPercentual: z.string().nullable(),
	comissao: z.string().nullable(),
})

/**
 * A A06 do Gerente: a leitura comum, mais as ações que são dele — a análise de crédito (task 65) e a
 * próxima etapa do financeiro (task 69) — e a venda com a comissão (task 70), que só ele lê por aqui.
 */
export const NegociacaoDoGerenteOutputSchema = DetalheDaNegociacaoOutputSchema.extend({
	acoes: z.array(z.enum(ACOES_DA_NEGOCIACAO_DO_GERENTE)),
	/** Nula antes do contrato, e no contrato de antes da 0057 sem evento de auditoria. */
	venda: VendaLidaSchema.nullable(),
	/** Task 35: o aviso de desistência ainda não tratado; com ele, a A06 oferece "Manter venda". */
	avisoDeDesistencia: z
		.object({ id: z.string(), motivo: z.string(), corretor: z.string(), avisadoEm: z.date() })
		.nullable(),
	/**
	 * O "Avançar para…" e o "Voltar para…" da negociação (pedido da Jhulyenne, 21/12), pelas regras do `ForcarEtapa`:
	 * à frente até o contrato; para trás só do financiamento ao início, sem processo vivo. Encerrada ou no contrato,
	 * nada para trás.
	 */
	forcar: DestinosDoForcarSchema,
})

/** A linha que o forçar da negociação alcança (`ForcarEtapa`): a entrega fica com o "Imóvel entregue". */
const LINHA_DO_FORCAR = ['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO', 'CONTRATO_ASSINADO'] as const
/** As etapas do processo que já não vivem: a volta ao início não esbarra nelas. */
const PROCESSO_ENCERRADO: ReadonlySet<string> = new Set(['CONFORME', 'CANCELADO', 'CREDITO_NAO_APROVADO'])

/**
 * Os destinos do forçar da negociação, para a A06 mostrar só o que a API aceita. O contrato pede o envio feito por fora
 * quando o processo que vai à conformidade não tem envio registrado (revisão da #441): o vivo sem envio, ou o que a
 * gerente vai abrir (sem processo, ou o encerrado sem conformidade). Com a correção do corretor aberta no processo
 * vivo, o contrato sai dos destinos e o `bloqueio` diz por quê (segunda revisão da #441): levar o processo à
 * conformidade é recusado com `CORRECAO_EM_ABERTO` até ela marcar "Corrigido".
 */
export function destinosDaNegociacao(
	etapa: string,
	processo: { etapa: string; enviado: boolean; inconformidade?: unknown } | null,
): { avancar: string[]; voltar: string[]; pedemEnvio: string[]; bloqueio?: 'CORRECAO_EM_ABERTO' } {
	const i = LINHA_DO_FORCAR.indexOf(etapa as (typeof LINHA_DO_FORCAR)[number])
	if (i < 0) return { avancar: [], voltar: [], pedemEnvio: [] }
	const processoVivo = processo !== null && !PROCESSO_ENCERRADO.has(processo.etapa)
	// a `inconformidade` da leitura é a correção aberta do processo vivo (`detalheDaNegociacao`, só no INCONFORME)
	const correcaoAberta = processoVivo && processo?.inconformidade != null
	const avancar = LINHA_DO_FORCAR.slice(i + 1).filter(e => !(correcaoAberta && e === 'CONTRATO_ASSINADO'))
	const contratoSemEnvio = processo?.etapa !== 'CONFORME' && !(processoVivo && processo?.enviado)
	return {
		avancar,
		voltar: etapa === 'FINANCIAMENTO_EM_ANDAMENTO' && !processoVivo ? ['INICIADA'] : [],
		pedemEnvio: contratoSemEnvio ? avancar.filter(e => e === 'CONTRATO_ASSINADO') : [],
		...(correcaoAberta ? { bloqueio: 'CORRECAO_EM_ABERTO' as const } : {}),
	}
}

/**
 * A06 · Negociação, na visão do Gerente (D06), e as abas Negociação e Financiamento do cliente (D05):
 * só leitura, de qualquer carteira. Traz o que a B08 traz — o financiamento, a pendência com o
 * corretor, o que falta para a documentação — menos o telefone: o Gerente vê, não opera (decisão 11).
 * A exceção é a análise de crédito (task 65), que é dele: `acoes` a oferece com o processo nos
 * documentos recebidos.
 */
@injectable()
export class DetalheDaNegociacao extends Handler<
	typeof DetalheDaNegociacaoInputSchema,
	typeof NegociacaoDoGerenteOutputSchema
> {
	readonly name = 'hub_detalhe_da_negociacao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = DetalheDaNegociacaoInputSchema
	readonly outputSchema = NegociacaoDoGerenteOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const detalhe = await this.leituras.detalheDaNegociacao(input.id)
		if (!detalhe) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA', { id: input.id })
		const avisados = ctx.usuario
			? await this.leituras.avisadosPelaGerente(
					{ entidade: 'negociacao', entidadeId: input.id, clienteId: detalhe.negociacao.clienteId },
					ctx.usuario.id,
				)
			: []
		return {
			...detalhe,
			forcar: { ...destinosDaNegociacao(detalhe.etapa, detalhe.financiamento), avisados },
		}
	}
}
