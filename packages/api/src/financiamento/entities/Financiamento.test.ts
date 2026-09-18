import { describe, expect, it } from 'bun:test'
import { EtapaProcesso as E, SITUACAO_NO_APP, TipoRetorno } from '../enums'
import { ProcessoCaixa, RetornoCaixa, Simulacao } from './index'

const id = () => crypto.randomUUID()
const novo = () => ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
export const numeros = {
	valorUnidade: '180000.00',
	rendaConsiderada: '3500.00',
	entrada: '10000.00',
	subsidio: '30000.00',
	fgts: '0.00',
	valorFinanciado: '145000.00',
	prazoMeses: 420,
	parcelaEstimada: '850.00',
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
}
describe('ProcessoCaixa', () => {
	for (const de of etapas)
		for (const para of etapas)
			it(`${de} → ${para}`, () => {
				const p = ProcessoCaixa.restore({
					...novo().toProps(),
					etapa: de as E,
					encerradoEm: ['RECUSADO', 'CONTRATO_ASSINADO'].includes(de) ? new Date() : null,
				})
				if (destinos[de].includes(para as E)) {
					p.avancar(para as E)
					expect(String(p.etapa)).toBe(para)
					expect(p.encerradoEm !== null).toBe(['RECUSADO', 'CONTRATO_ASSINADO'].includes(para))
				} else expect(() => p.avancar(para as E)).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			})
	for (const props of [
		{ etapa: 'INEXISTENTE' },
		{ etapa: E.RECUSADO },
		{ etapa: E.CONTRATO_ASSINADO },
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
	it('traduz os nove valores literais', () => {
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
		])
	})
})
describe('Simulacao', () => {
	it('aceita os números da Caixa sem fechar a conta', () =>
		expect(Simulacao.criar({ ...numeros, processoId: id(), registradaPor: id() }).valorFinanciado).toBe(
			'145000.00',
		))
	for (const campo of [
		'valorUnidade',
		'rendaConsiderada',
		'entrada',
		'subsidio',
		'fgts',
		'valorFinanciado',
		'parcelaEstimada',
	])
		for (const valor of ['-1.00', 'NaN', 'Infinity', '1.001', '10000000000.00'])
			it(`recusa ${campo}=${valor}`, () =>
				expect(() =>
					Simulacao.criar({ ...numeros, [campo]: valor, processoId: id(), registradaPor: id() }),
				).toThrow('SIMULACAO_INVALIDA'))
	for (const prazoMeses of [0, 421, 1.5, NaN])
		it(`recusa prazo ${prazoMeses}`, () =>
			expect(() =>
				Simulacao.criar({ ...numeros, prazoMeses, processoId: id(), registradaPor: id() }),
			).toThrow('SIMULACAO_INVALIDA'))
	for (const campo of ['valorFinanciado', 'parcelaEstimada'])
		it(`recusa ${campo} zero`, () =>
			expect(() =>
				Simulacao.criar({ ...numeros, [campo]: '0.00', processoId: id(), registradaPor: id() }),
			).toThrow('SIMULACAO_INVALIDA'))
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
