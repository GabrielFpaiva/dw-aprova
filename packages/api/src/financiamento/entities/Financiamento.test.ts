import { describe, expect, it } from 'bun:test'
import {
	ETAPAS_ENCERRADAS_PROCESSO as ENCERRADAS_NO_SCHEMA,
	ETAPAS_VIVAS_PROCESSO,
	etapaProcesso,
} from '@shared/db/drizzle/schema'
import { pdfDoProcesso, valores } from '@test/support/financiamento'
import { EtapaProcesso as E, ETAPAS_ENCERRADAS_PROCESSO, SITUACAO_NO_APP, TipoRetorno } from '../enums'
import { ProcessoCaixa, RetornoCaixa, Simulacao } from './index'
import { TRANSICOES } from './ProcessoCaixa'

const id = () => crypto.randomUUID()
const novo = () => ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
export const numeros = valores
/** Processo, autor e o PDF daquele processo: toda simulação nova tem o arquivo da Caixa. */
const comPdf = () => {
	const processoId = id()
	return { processoId, registradaPor: id(), pdf: pdfDoProcesso(processoId) }
}
const etapas = [
	'DOCUMENTOS_RECEBIDOS',
	'SIMULACAO',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'PENDENCIA',
	'APROVADO',
	'CONTRATO_EMITIDO',
	'CONTRATO_ASSINADO',
	'RECUSADO',
	'DESISTENCIA',
] as const
const destinos: Record<E, readonly E[]> = {
	DOCUMENTOS_RECEBIDOS: [E.SIMULACAO],
	SIMULACAO: [E.DOCUMENTACAO_ENVIADA],
	DOCUMENTACAO_ENVIADA: [E.EM_ANALISE],
	EM_ANALISE: [E.PENDENCIA, E.APROVADO, E.RECUSADO],
	PENDENCIA: [E.EM_ANALISE, E.APROVADO, E.RECUSADO],
	APROVADO: [E.CONTRATO_EMITIDO],
	CONTRATO_EMITIDO: [E.CONTRATO_ASSINADO],
	CONTRATO_ASSINADO: [],
	RECUSADO: [],
	DESISTENCIA: [],
}
describe('ProcessoCaixa', () => {
	for (const de of etapas)
		for (const para of etapas)
			it(`${de} → ${para}`, () => {
				const p = ProcessoCaixa.restore({
					...novo().toProps(),
					etapa: de as E,
					encerradoEm: ETAPAS_ENCERRADAS_PROCESSO.has(de as E) ? new Date() : null,
				})
				if (destinos[de].includes(para as E)) {
					p.avancar(para as E)
					expect(String(p.etapa)).toBe(para)
					expect(p.encerradoEm !== null).toBe(ETAPAS_ENCERRADAS_PROCESSO.has(para as E))
				} else expect(() => p.avancar(para as E)).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			})
	for (const props of [
		{ etapa: 'INEXISTENTE' },
		{ etapa: E.RECUSADO },
		{ etapa: E.CONTRATO_ASSINADO },
		{ etapa: E.DESISTENCIA },
		{ enviadoEm: new Date() },
		{ encerradoEm: new Date() },
	])
		it(`recusa corrupção ${JSON.stringify(props)}`, () => {
			expect(() =>
				ProcessoCaixa.restore({ ...novo().toProps(), ...props } as Parameters<
					typeof ProcessoCaixa.restore
				>[0]),
			).toThrow('PROCESSO_CORROMPIDO')
		})
	it('traduz os dez valores literais', () => {
		expect(Object.keys(SITUACAO_NO_APP).sort()).toEqual([...etapas].sort())
		expect(etapas.map(e => String(SITUACAO_NO_APP[e]))).toEqual([
			'EM_ANDAMENTO',
			'EM_ANDAMENTO',
			'EM_ANDAMENTO',
			'EM_ANDAMENTO',
			'PENDENCIA',
			'APROVADO',
			'CONTRATO',
			'CONTRATO',
			'RECUSADO',
			'RECUSADO',
		])
	})
})
describe('ProcessoCaixa · desistência', () => {
	const vivas = [
		E.DOCUMENTOS_RECEBIDOS,
		E.SIMULACAO,
		E.DOCUMENTACAO_ENVIADA,
		E.EM_ANALISE,
		E.PENDENCIA,
		E.APROVADO,
		E.CONTRATO_EMITIDO,
	]

	for (const etapa of vivas)
		it(`encerra o processo vivo em ${etapa}`, () => {
			const p = ProcessoCaixa.restore({ ...novo().toProps(), etapa })
			p.registrarDesistencia()
			expect(p.etapa).toBe(E.DESISTENCIA)
			expect(p.estaVivo).toBe(false)
			expect(p.encerradoEm).toBeInstanceOf(Date)
			expect(() => ProcessoCaixa.restore(p.toProps())).not.toThrow()
		})

	for (const etapa of [E.CONTRATO_ASSINADO, E.RECUSADO, E.DESISTENCIA])
		it(`recusa encerrar de novo o que já terminou em ${etapa}`, () => {
			const p = ProcessoCaixa.restore({ ...novo().toProps(), etapa, encerradoEm: new Date() })
			expect(() => p.registrarDesistencia()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
		})

	it('nenhuma etapa da Caixa avança para DESISTENCIA', () => {
		for (const destinos of Object.values(TRANSICOES)) expect(destinos).not.toContain(E.DESISTENCIA)
	})

	/**
	 * O índice do processo vivo e o CHECK do encerramento saem de `ETAPAS_VIVAS_PROCESSO`, na forma
	 * positiva. Se uma etapa nova entrar no enum sem ser classificada, este teste quebra antes de o
	 * banco aceitar dois processos vivos na mesma negociação.
	 */
	it('vivas e encerradas do schema particionam o enum e batem com o domínio', () => {
		const vivasDoSchema: string[] = [...ETAPAS_VIVAS_PROCESSO]
		const encerradasDoSchema: string[] = [...ENCERRADAS_NO_SCHEMA]
		expect(vivasDoSchema.filter(e => encerradasDoSchema.includes(e))).toEqual([])
		expect([...vivasDoSchema, ...encerradasDoSchema].sort()).toEqual([...etapaProcesso.enumValues].sort())
		expect([...ETAPAS_ENCERRADAS_PROCESSO].map(String).sort()).toEqual(encerradasDoSchema.sort())
		expect([...etapaProcesso.enumValues].map(String).sort()).toEqual(Object.values(E).map(String).sort())
	})
})
describe('Simulacao', () => {
	/** Gabriel, 23/09: "o fgts eh enviado do cliente, n tem nada a ver com a simulacao". */
	it('não tem fgts: o FGTS é documento do cliente, não valor da operação', () =>
		expect('fgts' in Simulacao.criar({ ...numeros, ...comPdf() }).toProps()).toBe(false))
	it('aceita os números da Caixa sem fechar a conta', () =>
		expect(Simulacao.criar({ ...numeros, ...comPdf() }).valorFinanciado).toBe('145000.00'))
	for (const campo of [
		'valorUnidade',
		'rendaConsiderada',
		'entrada',
		'subsidio',
		'valorFinanciado',
		'parcelaEstimada',
	])
		for (const valor of ['-1.00', 'NaN', 'Infinity', '1.001', '10000000000.00'])
			it(`recusa ${campo}=${valor}`, () =>
				expect(() => Simulacao.criar({ ...numeros, [campo]: valor, ...comPdf() })).toThrow(
					'SIMULACAO_INVALIDA',
				))
	for (const prazoMeses of [0, 421, 1.5, NaN])
		it(`recusa prazo ${prazoMeses}`, () =>
			expect(() => Simulacao.criar({ ...numeros, prazoMeses, ...comPdf() })).toThrow('SIMULACAO_INVALIDA'))
	for (const campo of ['valorFinanciado', 'parcelaEstimada'])
		it(`recusa ${campo} zero`, () =>
			expect(() => Simulacao.criar({ ...numeros, [campo]: '0.00', ...comPdf() })).toThrow(
				'SIMULACAO_INVALIDA',
			))
})
describe('RetornoCaixa', () => {
	for (const tipo of Object.values(TipoRetorno))
		it(`resolução de ${tipo}`, () => {
			const r = RetornoCaixa.criar({
				processoId: id(),
				tipo,
				descricao: 'Resposta Caixa',
				recebidoEm: new Date(),
				registradoPor: id(),
			})
			if (tipo === TipoRetorno.EXIGENCIA) {
				r.resolver(id())
				expect(r.resolvidoEm).toBeInstanceOf(Date)
				expect(() => r.resolver(id())).toThrow('PENDENCIA_JA_RESOLVIDA')
			} else expect(() => r.resolver(id())).toThrow('RETORNO_NAO_ADMITE_RESOLUCAO')
		})
})

describe('Simulacao · os campos do PDF da Caixa', () => {
	const processoId = id()
	const nova = (mudar: Record<string, unknown> = {}) =>
		Simulacao.criar({
			...valores,
			processoId,
			registradaPor: id(),
			pdf: pdfDoProcesso(processoId),
			...mudar,
		} as Parameters<typeof Simulacao.criar>[0])
	const campoDoErro = (mudar: Record<string, unknown>) => {
		try {
			nova(mudar)
		} catch (erro) {
			return {
				code: (erro as { code: string }).code,
				campo: (erro as { details: { campo: string } }).details.campo,
			}
		}
		return null
	}

	it('guarda tudo o que o correspondente conferiu, com proponentes, perguntas e o PDF', () => {
		const p = nova().toProps()
		expect(p).toMatchObject({
			...valores,
			processoId,
			pdf: { tipo: 'application/pdf', tamanhoBytes: 48_213 },
		})
		expect(p.proponentes).toHaveLength(2)
		expect(p.perguntas?.maisDeUmComprador).toBe(true)
	})

	for (const [campo, valor] of [
		['valorAvaliacao', '1.000,00'],
		['valorAvaliacao', null],
		['cotaMaximaPct', '100.01'],
		['cotaMaximaPct', '80,5'],
		['comprometimentoRendaPct', '-1'],
		['descontoJurosPct', '101'],
		['sistemaAmortizacao', '   '],
		['sistemaAmortizacao', null],
		['jurosNominais', 'x'.repeat(121)],
		['jurosEfetivos', ''],
		['itemProduto', ''],
		['seguradora', 'x'.repeat(121)],
		['dataSimulacao', '20/09/2026'],
		['dataSimulacao', '2026-02-31'],
		['dataSimulacao', null],
		['prazoMaximoMeses', 421],
		['prazoMaximoMeses', 0],
		['carenciaMeses', -1],
		['prazoConstrucaoMeses', 1.5],
	] as const)
		it(`recusa ${campo}=${JSON.stringify(valor)}`, () =>
			expect(campoDoErro({ [campo]: valor })).toEqual({ code: 'SIMULACAO_INVALIDA', campo }))

	it('recusa pergunta sem resposta', () =>
		expect(campoDoErro({ perguntas: { ...valores.perguntas, servidorPublico: undefined } })).toEqual({
			code: 'SIMULACAO_INVALIDA',
			campo: 'perguntas.servidorPublico',
		}))

	it('recusa simulação sem proponente', () =>
		expect(campoDoErro({ proponentes: [] })).toEqual({ code: 'SIMULACAO_INVALIDA', campo: 'proponentes' }))

	for (const [campo, valor] of [
		['participacaoPct', '0'],
		['participacaoPct', '100.5'],
		['renda', '-1'],
		['renda', '2.100,00'],
		['nascimento', '1990-13-01'],
	] as const)
		it(`recusa proponente com ${campo}=${valor}, e diz qual`, () =>
			expect(
				campoDoErro({ proponentes: [valores.proponentes[0], { ...valores.proponentes[1], [campo]: valor }] }),
			).toEqual({ code: 'SIMULACAO_INVALIDA', campo: `proponentes.1.${campo}` }))

	it('não põe nascimento nem renda do proponente no erro', () => {
		try {
			nova({ proponentes: [{ ...valores.proponentes[0], renda: '-5' }] })
		} catch (erro) {
			expect(JSON.stringify((erro as { details: unknown }).details)).not.toContain('-5')
			expect(JSON.stringify((erro as { details: unknown }).details)).not.toContain('1990')
		}
	})

	it('opcionais podem vir nulos; texto é aparado e percentual normalizado', () => {
		const p = nova({
			prazoMaximoMeses: null,
			seguradora: null,
			tipoPagamento: null,
			descontoJurosPct: null,
			tipoPessoa: null,
			tipoFinanciamento: null,
			cidade: null,
			sistemaAmortizacao: '  PRICE / TR  ',
			cotaMaximaPct: '80',
			proponentes: [{ nascimento: '1990-03-15', renda: '2100', participacaoPct: '100' }],
		}).toProps()
		expect(p.sistemaAmortizacao).toBe('PRICE / TR')
		expect(p.cotaMaximaPct).toBe('80.00')
		expect(p.proponentes).toEqual([{ nascimento: '1990-03-15', renda: '2100.00', participacaoPct: '100.00' }])
	})

	it('o PDF tem de ser deste processo: o de outro processo nunca vira desta simulação', () => {
		expect(campoDoErro({ pdf: pdfDoProcesso(id()) })).toEqual({ code: 'SIMULACAO_INVALIDA', campo: 'pdf' })
		expect(campoDoErro({ pdf: { ...pdfDoProcesso(processoId), tipo: 'text/plain' } })).toEqual({
			code: 'SIMULACAO_INVALIDA',
			campo: 'pdf',
		})
		expect(campoDoErro({ pdf: { ...pdfDoProcesso(processoId), tamanhoBytes: 0 } })).toEqual({
			code: 'SIMULACAO_INVALIDA',
			campo: 'pdf',
		})
	})

	it('restaura a simulação antiga, de antes do PDF, com tudo o que é novo nulo', () => {
		const antiga = Simulacao.restore({
			id: id(),
			processoId,
			registradaPor: id(),
			registradaEm: new Date('2026-09-01'),
			valorUnidade: '180000.00',
			rendaConsiderada: '3500.00',
			entrada: '10000.00',
			subsidio: '30000.00',
			valorFinanciado: '145000.00',
			prazoMeses: 420,
			parcelaEstimada: '850.00',
			...Simulacao.SEM_CAMPOS_DO_PDF,
		})
		expect(antiga.pdf).toBeNull()
		expect(antiga.toProps().proponentes).toEqual([])
		expect(antiga.toProps().perguntas).toBeNull()
	})

	it('valor mal formado é recusado do mesmo jeito venha do leitor ou da mão', () => {
		const doLeitor = campoDoErro({ valorUnidade: 'R$ 1.234,56' })
		const digitado = campoDoErro({ valorUnidade: 'R$ 1.234,56', dataSimulacao: '2026-01-01' })
		expect(doLeitor).toEqual({ code: 'SIMULACAO_INVALIDA', campo: 'valorUnidade' })
		expect(digitado).toEqual(doLeitor)
	})
})
