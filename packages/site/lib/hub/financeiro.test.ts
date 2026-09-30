import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ErroDaApi } from './api'
import {
	corpoDoRegistro,
	dataDeNegocio,
	ETAPA_DO_FINANCEIRO,
	ETAPAS_DO_FINANCEIRO,
	encerraORegistro,
	etapaDoFinanceiro,
	type FinanceiroLido,
	FORMA_DE_PAGAMENTO,
	FORMAS_DE_PAGAMENTO,
	formaDePagamento,
	linhasDoFinanceiro,
	mensagemDoErroDoFinanceiro,
	NUMERO_DA_NOTA_MAXIMO,
	proximoPasso,
	type RegistroDigitado,
} from './financeiro'

const API = join(import.meta.dir, '..', '..', '..', 'api', 'src', 'financeiro')
const fonte = (arquivo: string) => readFileSync(join(API, arquivo), 'utf-8')

/** 30/09/2026, 10 h em João Pessoa. */
const AGORA = new Date('2026-09-30T13:00:00Z')

const digitado = (mudar: Partial<RegistroDigitado> = {}): RegistroDigitado => ({
	data: '25/09/2026',
	numero: 'NFS-e 457',
	valor: 'R$ 4.500,50',
	forma: 'PIX',
	...mudar,
})

const lido = (mudar: Partial<FinanceiroLido> = {}): FinanceiroLido => ({
	id: 'f1',
	negociacaoId: 'n1',
	etapa: 'AGUARDANDO_PREFEITURA',
	prefeituraPagouEm: null,
	nota: null,
	pagamento: null,
	abertoEm: new Date('2026-09-18T15:00:00Z'),
	atualizadoEm: new Date('2026-09-18T15:00:00Z'),
	encerradoEm: null,
	...mudar,
})

describe('financeiro no Hub (task 69)', () => {
	/** A tela e a API falam das mesmas etapas e formas: o teste lê os enums da API. */
	it('as etapas e as formas são as da API, e cada uma tem rótulo', () => {
		const enums = fonte('enums/index.ts')
		const valores = (nome: string) =>
			[...(enums.split(`export enum ${nome} {`)[1]?.split('}')[0] ?? '').matchAll(/= '(\w+)'/g)].map(
				m => m[1],
			)
		expect(valores('EtapaFinanceiro')).toEqual([...ETAPAS_DO_FINANCEIRO])
		expect(valores('FormaDePagamento')).toEqual([...FORMAS_DE_PAGAMENTO])
		expect(Object.keys(ETAPA_DO_FINANCEIRO)).toEqual([...ETAPAS_DO_FINANCEIRO])
		expect(Object.keys(FORMA_DE_PAGAMENTO)).toEqual([...FORMAS_DE_PAGAMENTO])
	})

	it('o limite do número da nota é o da entidade', () => {
		expect(fonte('entities/Financeiro.ts')).toContain(`NUMERO_DA_NOTA = { maximo: ${NUMERO_DA_NOTA_MAXIMO} }`)
	})

	it('etapa e forma que a tela não conhece não derrubam a tela: selo neutro e o valor lido', () => {
		expect(etapaDoFinanceiro('ESTORNADO')).toEqual({ rotulo: 'Etapa não reconhecida', tom: 'neutro' })
		expect(etapaDoFinanceiro('toString')).toEqual({ rotulo: 'Etapa não reconhecida', tom: 'neutro' })
		expect(formaDePagamento('CRIPTO')).toBe('CRIPTO')
		expect(proximoPasso('ESTORNADO')).toBeNull()
	})

	it('cada etapa oferece o passo seguinte, e o encerrado nenhum', () => {
		expect(ETAPAS_DO_FINANCEIRO.map(proximoPasso)).toEqual([
			'prefeitura',
			'nota',
			'pagamento',
			'encerramento',
			null,
		])
	})

	it('o painel diz cada etapa, com "—" no que ainda não chegou', () => {
		expect(linhasDoFinanceiro(lido())).toEqual([
			{ rotulo: 'Etapa', valor: 'Aguardando a prefeitura' },
			{ rotulo: 'Aberto em', valor: '18/09/2026' },
			{ rotulo: 'Prefeitura pagou em', valor: '—', tom: 'apagado' },
			{ rotulo: 'Nota', valor: '—', tom: 'apagado' },
			{ rotulo: 'Pagamento', valor: '—', tom: 'apagado' },
			{ rotulo: 'Encerrado em', valor: '—', tom: 'apagado' },
		])
		const fim = linhasDoFinanceiro(
			lido({
				etapa: 'ENCERRADO',
				prefeituraPagouEm: '2026-09-20',
				nota: { numero: 'NFS-e 457', emitidaEm: '2026-09-22', valor: '4500.50' },
				pagamento: { pagoEm: '2026-09-25', valor: '4500.00', forma: 'TRANSFERENCIA' },
				encerradoEm: new Date('2026-09-26T15:00:00Z'),
			}),
		)
		expect(fim.map(l => l.valor)).toEqual([
			'Encerrado',
			'18/09/2026',
			'20/09/2026',
			'NFS-e 457 · 22/09/2026 · R$ 4.500,50',
			'R$ 4.500 · Transferência · 25/09/2026',
			'26/09/2026',
		])
	})

	it('a data de negócio vira dd/mm/aaaa', () => {
		expect(dataDeNegocio('2026-09-05')).toBe('05/09/2026')
	})

	describe('o corpo de cada passo, com as recusas da API antes dela', () => {
		it('prefeitura: só a data, como aaaa-mm-dd', () => {
			expect(corpoDoRegistro('prefeitura', digitado(), AGORA)).toEqual({ corpo: { pagoEm: '2026-09-25' } })
		})

		it('nota: número aparado, data e valor com ponto', () => {
			expect(corpoDoRegistro('nota', digitado({ numero: '  NFS-e 457 ' }), AGORA)).toEqual({
				corpo: { numero: 'NFS-e 457', emitidaEm: '2026-09-25', valor: '4500.50' },
			})
		})

		it('pagamento: data, valor e forma', () => {
			expect(corpoDoRegistro('pagamento', digitado({ valor: 'R$ 4.500' }), AGORA)).toEqual({
				corpo: { pagoEm: '2026-09-25', valor: '4500.00', forma: 'PIX' },
			})
		})

		it('encerramento: sem corpo', () => {
			expect(corpoDoRegistro('encerramento', digitado({ data: '' }), AGORA)).toEqual({ corpo: {} })
		})

		it('a data: hoje passa, amanhã não; nem antes de 2000; nem dia que não existe', () => {
			expect(corpoDoRegistro('prefeitura', digitado({ data: '30/09/2026' }), AGORA)).toEqual({
				corpo: { pagoEm: '2026-09-30' },
			})
			expect(corpoDoRegistro('prefeitura', digitado({ data: '01/10/2026' }), AGORA)).toMatchObject({
				campo: 'data',
				erro: 'A data não pode ser depois de hoje.',
			})
			expect(corpoDoRegistro('prefeitura', digitado({ data: '29/09/0026' }), AGORA)).toMatchObject({
				campo: 'data',
			})
			expect(corpoDoRegistro('prefeitura', digitado({ data: '31/09/2026' }), AGORA)).toMatchObject({
				campo: 'data',
				erro: 'Data inválida. Use dd/mm/aaaa.',
			})
		})

		/** 23 h de 30/09 em João Pessoa já é 01/10 em UTC: "hoje" é o do negócio. */
		it('hoje é o dia de João Pessoa, e não o de UTC', () => {
			const noite = new Date('2026-10-01T02:00:00Z')
			expect(corpoDoRegistro('prefeitura', digitado({ data: '30/09/2026' }), noite)).toEqual({
				corpo: { pagoEm: '2026-09-30' },
			})
			expect(corpoDoRegistro('prefeitura', digitado({ data: '01/10/2026' }), noite)).toMatchObject({
				campo: 'data',
			})
		})

		it('o valor: zero, vazio e mais de dez dígitos inteiros voltam no campo', () => {
			for (const valor of ['', 'R$ 0', 'R$ 0,00', '12345678901'])
				expect(corpoDoRegistro('nota', digitado({ valor }), AGORA)).toMatchObject({ campo: 'valor' })
		})

		it('o número da nota: vazio e acima do limite voltam no campo, contado depois do trim', () => {
			expect(corpoDoRegistro('nota', digitado({ numero: '   ' }), AGORA)).toMatchObject({ campo: 'numero' })
			const limite = 'N'.repeat(NUMERO_DA_NOTA_MAXIMO)
			expect(corpoDoRegistro('nota', digitado({ numero: `  ${limite}  ` }), AGORA)).toMatchObject({
				corpo: { numero: limite },
			})
			expect(corpoDoRegistro('nota', digitado({ numero: `${limite}N` }), AGORA)).toMatchObject({
				campo: 'numero',
			})
		})

		it('o pagamento sem forma volta no campo', () => {
			expect(corpoDoRegistro('pagamento', digitado({ forma: '' }), AGORA)).toMatchObject({ campo: 'forma' })
		})
	})

	it('a etapa que já andou, a negociação cancelada e o fora do alcance fecham o diálogo', () => {
		for (const codigo of [
			'TRANSICAO_DE_FINANCEIRO_INVALIDA',
			'NEGOCIACAO_ENCERRADA',
			'FINANCEIRO_NAO_ENCONTRADO',
		]) {
			const erro = new ErroDaApi(codigo === 'FINANCEIRO_NAO_ENCONTRADO' ? 404 : 409, codigo)
			expect(encerraORegistro(erro)).toBe(true)
			expect(mensagemDoErroDoFinanceiro(erro)).not.toContain('Tente de novo')
		}
		const invalido = new ErroDaApi(400, 'FINANCEIRO_INVALIDO')
		expect(encerraORegistro(invalido)).toBe(false)
		expect(mensagemDoErroDoFinanceiro(invalido)).toContain('Confira a data e o valor')
		expect(encerraORegistro(new Error('rede'))).toBe(false)
	})
})
