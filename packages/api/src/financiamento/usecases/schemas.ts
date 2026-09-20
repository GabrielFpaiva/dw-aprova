import { z } from 'zod'
import { EtapaProcesso, TipoRetorno } from '../enums'
export const IdInput = z.object({ id: z.uuid() })
export const IdOutput = z.object({ id: z.string() })
export const EtapaOutput = z.object({ etapa: z.enum(EtapaProcesso) })
export const ValoresInput = z.object({
	valorUnidade: z.string(),
	rendaConsiderada: z.string(),
	entrada: z.string(),
	subsidio: z.string(),
	fgts: z.string(),
	valorFinanciado: z.string(),
	prazoMeses: z.number(),
	parcelaEstimada: z.string(),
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
export const SimulacaoOutput = ValoresInput.extend({
	id: z.string(),
	processoId: z.string(),
	registradaPor: z.string(),
	registradaEm: z.date(),
})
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
