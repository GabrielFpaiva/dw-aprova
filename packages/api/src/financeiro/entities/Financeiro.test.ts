import { describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import type { BaseError } from '@shared/types/BaseError'
import { EtapaFinanceiro as E, FormaDePagamento } from '../enums'
import { Financeiro, type FinanceiroProps } from './Financeiro'

const AGORA = new Date('2026-09-30T15:00:00.000Z')
const DEPOIS = new Date('2026-10-20T15:00:00.000Z')

const erro = (fn: () => unknown): string => {
	try {
		fn()
	} catch (e) {
		return (e as BaseError<string>).code
	}
	throw new Error('esperava erro, e nada foi lançado')
}

const aberto = () => Financeiro.abrir({ negociacaoId: randomUUID(), processoId: randomUUID() }, AGORA)

const nota = { numero: ' 2026/0457 ', emitidaEm: '2026-10-05', valor: '4500' }
const pagamento = { pagoEm: '2026-10-15', valor: '4500.5', forma: FormaDePagamento.PIX }

/** Um registro levado até a etapa pedida pelo caminho feliz. */
const ate = (etapa: E): Financeiro => {
	const f = aberto()
	if (etapa === E.AGUARDANDO_PREFEITURA) return f
	f.registrarPagamentoDaPrefeitura('2026-10-01', DEPOIS)
	if (etapa === E.PREFEITURA_PAGOU) return f
	f.registrarNota(nota, DEPOIS)
	if (etapa === E.NOTA_EMITIDA) return f
	f.registrarPagamento(pagamento, DEPOIS)
	if (etapa === E.PAGAMENTO_EFETUADO) return f
	f.encerrar(DEPOIS)
	return f
}

describe('Financeiro', () => {
	it('nasce aguardando a prefeitura, sem nada registrado', () => {
		const f = aberto()

		expect(f.etapa).toBe(E.AGUARDANDO_PREFEITURA)
		expect(f.toProps()).toMatchObject({
			prefeituraPagouEm: null,
			notaNumero: null,
			notaEmitidaEm: null,
			notaValor: null,
			pagamentoEm: null,
			pagamentoValor: null,
			pagamentoForma: null,
			criadoEm: AGORA,
			atualizadoEm: AGORA,
			encerradoEm: null,
		})
	})

	it('anda pelo caminho inteiro, guardando o que cada etapa registra', () => {
		const f = ate(E.ENCERRADO)

		expect(f.etapa).toBe(E.ENCERRADO)
		expect(f.toProps()).toMatchObject({
			prefeituraPagouEm: '2026-10-01',
			notaNumero: '2026/0457',
			notaEmitidaEm: '2026-10-05',
			notaValor: '4500.00',
			pagamentoEm: '2026-10-15',
			pagamentoValor: '4500.50',
			pagamentoForma: FormaDePagamento.PIX,
			atualizadoEm: DEPOIS,
			encerradoEm: DEPOIS,
		})
	})

	it('não pula etapa', () => {
		expect(erro(() => aberto().registrarNota(nota, DEPOIS))).toBe('TRANSICAO_DE_FINANCEIRO_INVALIDA')
		expect(erro(() => aberto().registrarPagamento(pagamento, DEPOIS))).toBe(
			'TRANSICAO_DE_FINANCEIRO_INVALIDA',
		)
		expect(erro(() => aberto().encerrar(DEPOIS))).toBe('TRANSICAO_DE_FINANCEIRO_INVALIDA')
		expect(erro(() => ate(E.PREFEITURA_PAGOU).registrarPagamento(pagamento, DEPOIS))).toBe(
			'TRANSICAO_DE_FINANCEIRO_INVALIDA',
		)
	})

	it('não volta nem repete etapa: o registro errado não se sobrescreve', () => {
		expect(erro(() => ate(E.PREFEITURA_PAGOU).registrarPagamentoDaPrefeitura('2026-10-02', DEPOIS))).toBe(
			'TRANSICAO_DE_FINANCEIRO_INVALIDA',
		)
		expect(erro(() => ate(E.NOTA_EMITIDA).registrarNota(nota, DEPOIS))).toBe(
			'TRANSICAO_DE_FINANCEIRO_INVALIDA',
		)
		expect(erro(() => ate(E.ENCERRADO).encerrar(DEPOIS))).toBe('TRANSICAO_DE_FINANCEIRO_INVALIDA')
	})

	it('a recusa não muda nada', () => {
		const f = ate(E.PREFEITURA_PAGOU)
		const antes = f.toProps()

		erro(() => f.registrarPagamento(pagamento, AGORA))
		erro(() => f.registrarNota({ ...nota, valor: '0' }, AGORA))

		expect(f.toProps()).toEqual(antes)
	})

	it('recusa data que não existe ou que ainda não chegou', () => {
		const amanha = '2026-10-21'
		expect(erro(() => aberto().registrarPagamentoDaPrefeitura('2026-02-30', DEPOIS))).toBe(
			'FINANCEIRO_INVALIDO',
		)
		expect(erro(() => aberto().registrarPagamentoDaPrefeitura('01/10/2026', DEPOIS))).toBe(
			'FINANCEIRO_INVALIDO',
		)
		// o ano de dois dígitos que vira 0026 (revisar-pr, #129): antes de 2000 não é data deste negócio
		for (const antiga of ['0026-09-29', '1999-12-31'])
			expect(erro(() => aberto().registrarPagamentoDaPrefeitura(antiga, DEPOIS))).toBe('FINANCEIRO_INVALIDO')
		expect(erro(() => aberto().registrarPagamentoDaPrefeitura(amanha, DEPOIS))).toBe('FINANCEIRO_INVALIDO')
		expect(erro(() => ate(E.PREFEITURA_PAGOU).registrarNota({ ...nota, emitidaEm: amanha }, DEPOIS))).toBe(
			'FINANCEIRO_INVALIDO',
		)
		expect(erro(() => ate(E.NOTA_EMITIDA).registrarPagamento({ ...pagamento, pagoEm: amanha }, DEPOIS))).toBe(
			'FINANCEIRO_INVALIDO',
		)
	})

	it('o dia de hoje vale, no fuso de João Pessoa', () => {
		// 30/09 às 23h30 em João Pessoa já é 01/10 em UTC: "hoje" ainda é 30/09.
		const noiteDoDia30 = new Date('2026-10-01T02:30:00.000Z')
		const f = aberto()

		f.registrarPagamentoDaPrefeitura('2026-09-30', noiteDoDia30)
		expect(f.toProps().prefeituraPagouEm).toBe('2026-09-30')
		expect(erro(() => aberto().registrarPagamentoDaPrefeitura('2026-10-01', noiteDoDia30))).toBe(
			'FINANCEIRO_INVALIDO',
		)
	})

	it('recusa valor zerado, negativo, com mais de dois decimais ou grande demais para a coluna', () => {
		for (const valor of ['0', '0.00', '-10', '10.123', '1,50', 'abc', '12345678901'])
			expect(erro(() => ate(E.PREFEITURA_PAGOU).registrarNota({ ...nota, valor }, DEPOIS))).toBe(
				'FINANCEIRO_INVALIDO',
			)
		expect(erro(() => ate(E.NOTA_EMITIDA).registrarPagamento({ ...pagamento, valor: '0' }, DEPOIS))).toBe(
			'FINANCEIRO_INVALIDO',
		)
	})

	it('recusa número de nota vazio ou longo demais', () => {
		expect(erro(() => ate(E.PREFEITURA_PAGOU).registrarNota({ ...nota, numero: '   ' }, DEPOIS))).toBe(
			'FINANCEIRO_INVALIDO',
		)
		expect(
			erro(() => ate(E.PREFEITURA_PAGOU).registrarNota({ ...nota, numero: '1'.repeat(61) }, DEPOIS)),
		).toBe('FINANCEIRO_INVALIDO')
	})

	/** O limite é de caracteres, como o `varchar(60)` e o site (`[...numero]`), não de unidades UTF-16. */
	it('conta o número da nota em caracteres: 60 emojis cabem, 61 não', () => {
		const financeiro = ate(E.PREFEITURA_PAGOU)
		financeiro.registrarNota({ ...nota, numero: '🧾'.repeat(60) }, DEPOIS)
		expect(financeiro.toProps().notaNumero).toBe('🧾'.repeat(60))
		expect(
			erro(() => ate(E.PREFEITURA_PAGOU).registrarNota({ ...nota, numero: '🧾'.repeat(61) }, DEPOIS)),
		).toBe('FINANCEIRO_INVALIDO')
	})

	it('recusa forma de pagamento fora da lista', () => {
		expect(
			erro(() =>
				ate(E.NOTA_EMITIDA).registrarPagamento(
					{ ...pagamento, forma: 'DINHEIRO' as FormaDePagamento },
					DEPOIS,
				),
			),
		).toBe('FINANCEIRO_INVALIDO')
	})

	describe('restore', () => {
		const props = (etapa: E): FinanceiroProps => ate(etapa).toProps()

		it('volta do banco em qualquer etapa', () => {
			for (const etapa of Object.values(E)) expect(Financeiro.restore(props(etapa)).etapa).toBe(etapa)
		})

		it('recusa etapa sem o que ela registra, ou com o que ainda não aconteceu', () => {
			const corrompidos: FinanceiroProps[] = [
				{ ...props(E.PREFEITURA_PAGOU), prefeituraPagouEm: null },
				{ ...props(E.AGUARDANDO_PREFEITURA), prefeituraPagouEm: '2026-10-01' },
				{ ...props(E.NOTA_EMITIDA), notaValor: null },
				{ ...props(E.PREFEITURA_PAGOU), notaNumero: '1' },
				{ ...props(E.PAGAMENTO_EFETUADO), pagamentoForma: null },
				{ ...props(E.NOTA_EMITIDA), pagamentoEm: '2026-10-15' },
				{ ...props(E.ENCERRADO), encerradoEm: null },
				{ ...props(E.PAGAMENTO_EFETUADO), encerradoEm: DEPOIS },
				{ ...props(E.AGUARDANDO_PREFEITURA), etapa: 'PAGO' as E },
			]
			for (const p of corrompidos) expect(erro(() => Financeiro.restore(p))).toBe('FINANCEIRO_CORROMPIDO')
		})
	})
})
