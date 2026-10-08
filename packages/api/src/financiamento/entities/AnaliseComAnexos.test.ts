import { describe, expect, it } from 'bun:test'
import { EtapaProcesso as E, ResultadoAnaliseCredito as R } from '../enums'
import { ProcessoCaixa } from './index'
import { chaveDoPrintDaAnalise, DESCRICAO_DA_ANALISE, ehChaveDoPrintDoProcesso } from './ProcessoCaixa'

const id = () => crypto.randomUUID()
const novo = () => ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
const printDe = (p: ProcessoCaixa, contentType = 'image/png') => ({
	chave: chaveDoPrintDaAnalise(p.id.value, id(), contentType),
	contentType,
})

/**
 * Task 96 (reunião de 08/10): o correspondente pode anexar um print e escrever uma descrição ao
 * registrar a análise de crédito, em qualquer resultado, inclusive no aprovado. Os dois são opcionais.
 */
describe('ProcessoCaixa · print e descrição da análise de crédito (task 96)', () => {
	const por = id()

	for (const resultado of [R.APROVADO_30, R.APROVADO_25, R.RECUSADO])
		it(`${resultado} guarda o print e a descrição aparada`, () => {
			const p = novo()
			const print = printDe(p)
			p.registrarAnaliseDeCredito(resultado, null, por, {
				descricao: '  consulta no sistema do banco  ',
				print,
			})
			expect(p.credito).toMatchObject({ resultado, descricao: 'consulta no sistema do banco', print })
			expect(() => ProcessoCaixa.restore(p.toProps())).not.toThrow()
		})

	it('o condicionado leva a condição, o print e a descrição juntos', () => {
		const p = novo()
		const print = printDe(p, 'application/pdf')
		p.registrarAnaliseDeCredito(R.CONDICIONADO, 'entrada de R$ 20 mil', por, {
			descricao: 'ver print',
			print,
		})
		expect(p.etapa).toBe(E.CREDITO_NAO_APROVADO)
		expect(p.credito).toMatchObject({ condicao: 'entrada de R$ 20 mil', descricao: 'ver print', print })
	})

	it('sem print e sem descrição continua valendo, com os dois nulos', () => {
		const p = novo()
		p.registrarAnaliseDeCredito(R.APROVADO_30, null, por)
		expect(p.credito).toMatchObject({ descricao: null, print: null })
	})

	it('descrição só de espaços vira nenhuma', () => {
		const p = novo()
		p.registrarAnaliseDeCredito(R.APROVADO_30, null, por, { descricao: '   ' })
		expect(p.credito?.descricao).toBeNull()
	})

	it('descrição acima do limite é recusada, e o processo não anda', () => {
		const p = novo()
		expect(() =>
			p.registrarAnaliseDeCredito(R.APROVADO_30, null, por, {
				descricao: 'x'.repeat(DESCRICAO_DA_ANALISE.maximo + 1),
			}),
		).toThrow('ANALISE_DE_CREDITO_INVALIDA')
		expect(p.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
		expect(p.credito).toBeNull()
	})

	it('a descrição conta em pontos de código: um emoji é um caractere', () => {
		const p = novo()
		p.registrarAnaliseDeCredito(R.APROVADO_30, null, por, {
			descricao: '👍'.repeat(DESCRICAO_DA_ANALISE.maximo),
		})
		expect(p.etapa).toBe(E.ANALISE_CREDITO)
	})

	it('print de outro processo é recusado', () => {
		const p = novo()
		const outro = novo()
		expect(() => p.registrarAnaliseDeCredito(R.APROVADO_30, null, por, { print: printDe(outro) })).toThrow(
			'ANALISE_DE_CREDITO_INVALIDA',
		)
		expect(p.credito).toBeNull()
	})

	it('print com tipo fora da lista é recusado', () => {
		const p = novo()
		const chave = chaveDoPrintDaAnalise(p.id.value, id(), 'image/png')
		expect(() =>
			p.registrarAnaliseDeCredito(R.APROVADO_30, null, por, { print: { chave, contentType: 'text/html' } }),
		).toThrow('ANALISE_DE_CREDITO_INVALIDA')
	})

	it('print cuja extensão não bate com o tipo é recusado', () => {
		const p = novo()
		const chave = chaveDoPrintDaAnalise(p.id.value, id(), 'image/png')
		expect(() =>
			p.registrarAnaliseDeCredito(R.APROVADO_30, null, por, {
				print: { chave, contentType: 'application/pdf' },
			}),
		).toThrow('ANALISE_DE_CREDITO_INVALIDA')
	})

	it('a chave é deste processo, com id nosso e a extensão do tipo', () => {
		const processo = id()
		const chave = chaveDoPrintDaAnalise(processo, id(), 'image/jpeg')
		expect(chave).toMatch(new RegExp(`^analise/${processo}/[0-9a-f-]{36}\\.jpg$`))
		expect(ehChaveDoPrintDoProcesso(chave, processo)).toBe(true)
		expect(ehChaveDoPrintDoProcesso(chave, id())).toBe(false)
		expect(ehChaveDoPrintDoProcesso(`analise/${processo}/../x.png`, processo)).toBe(false)
	})

	it('o processo de antes da task 96, sem print nem descrição, continua válido', () => {
		const p = novo()
		p.registrarAnaliseDeCredito(R.APROVADO_30, null, por)
		const { descricao: _d, print: _p, ...antigo } = p.toProps().credito!
		expect(() => ProcessoCaixa.restore({ ...p.toProps(), credito: antigo })).not.toThrow()
	})

	it('restore recusa descrição sem aparar ou acima do limite', () => {
		const p = novo()
		p.registrarAnaliseDeCredito(R.APROVADO_30, null, por)
		const credito = p.toProps().credito!
		for (const descricao of [' com espaço ', 'x'.repeat(DESCRICAO_DA_ANALISE.maximo + 1)])
			expect(() => ProcessoCaixa.restore({ ...p.toProps(), credito: { ...credito, descricao } })).toThrow(
				'PROCESSO_CORROMPIDO',
			)
	})
})
