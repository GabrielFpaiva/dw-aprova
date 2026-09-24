import { z } from 'zod'
import type { Simulacao } from '../entities'
import { EtapaProcesso, TipoRetorno } from '../enums'
export const IdInput = z.object({ id: z.uuid() })
export const IdOutput = z.object({ id: z.string() })
export const EtapaOutput = z.object({ etapa: z.enum(EtapaProcesso) })
/**
 * O que o correspondente salva na C04 depois de conferir a leitura do PDF. Solto de propósito:
 * dinheiro e percentual chegam como texto decimal, e quem recusa valor mal formado é a entidade —
 * do mesmo jeito venha ele do leitor ou da mão, com `SIMULACAO_INVALIDA` e o `campo`.
 */
/** Opcional no PDF: a C04 manda `null` quando o campo não tem valor. */
const opcional = <T extends z.ZodType>(t: T) => t.nullable()
export const ValoresInput = z.object({
	valorAvaliacao: z.string(),
	valorUnidade: z.string(),
	valorFinanciado: z.string(),
	entrada: z.string(),
	subsidio: z.string(),
	cotaMaximaPct: z.string(),
	comprometimentoRendaPct: z.string(),
	prazoMeses: z.number(),
	prazoMaximoMeses: opcional(z.number()),
	carenciaMeses: opcional(z.number()),
	sistemaAmortizacao: z.string(),
	seguradora: opcional(z.string()),
	tipoPagamento: opcional(z.string()),
	parcelaEstimada: z.string(),
	jurosNominais: z.string(),
	jurosEfetivos: z.string(),
	descontoJurosPct: opcional(z.string()),
	tipoPessoa: opcional(z.string()),
	tipoFinanciamento: opcional(z.string()),
	cidade: opcional(z.string()),
	itemProduto: z.string(),
	rendaConsiderada: z.string(),
	prazoConstrucaoMeses: opcional(z.number()),
	dataSimulacao: z.string(),
	proponentes: z.array(z.object({ nascimento: z.string(), renda: z.string(), participacaoPct: z.string() })),
	perguntas: z.object({
		fgtsTresAnos: z.boolean(),
		subsidioAnterior: z.boolean(),
		relacionamentoCaixa: z.boolean(),
		servidorPublico: z.boolean(),
		creditoSalarioOuPrevidencia: z.boolean(),
		maisDeUmComprador: z.boolean(),
		loteAlienado: z.boolean(),
	}),
})
export const ProcessoOutput = z.object({
	id: z.string(),
	negociacaoId: z.string(),
	etapa: z.enum(EtapaProcesso),
	protocolo: z.string().nullable(),
	enviadoEm: z.date().nullable(),
	abertoPor: z.string(),
	criadoEm: z.date(),
	atualizadoEm: z.date(),
	encerradoEm: z.date().nullable(),
})
/**
 * Uma simulação lida pelo Hub. A antiga (antes do PDF) tem os campos novos nulos, `proponentes`
 * vazio e `perguntas` nulo. A chave do arquivo não sai: quem quer o PDF baixa pela rota dele.
 */
export const SimulacaoOutput = ValoresInput.extend({
	id: z.string(),
	processoId: z.string(),
	registradaPor: z.string(),
	registradaEm: z.date(),
	valorAvaliacao: z.string().nullable(),
	cotaMaximaPct: z.string().nullable(),
	comprometimentoRendaPct: z.string().nullable(),
	sistemaAmortizacao: z.string().nullable(),
	jurosNominais: z.string().nullable(),
	jurosEfetivos: z.string().nullable(),
	itemProduto: z.string().nullable(),
	dataSimulacao: z.string().nullable(),
	perguntas: ValoresInput.shape.perguntas.nullable(),
	temPdf: z.boolean(),
})
export function simulacaoParaSaida(s: Simulacao): z.infer<typeof SimulacaoOutput> {
	const { pdf, ...resto } = s.toProps()
	return { ...resto, temPdf: pdf !== null }
}
export const RetornoOutput = z.object({
	id: z.string(),
	processoId: z.string(),
	tipo: z.enum(TipoRetorno),
	descricao: z.string(),
	recebidoEm: z.date(),
	registradoPor: z.string(),
	resolvidoEm: z.date().nullable(),
	resolvidoPor: z.string().nullable(),
})
