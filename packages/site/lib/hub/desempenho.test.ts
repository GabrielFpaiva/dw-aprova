import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ErroDaApi } from './api'
import {
	caminhoDoDesempenho,
	mensagemDoErroDaMeta,
	mesAberto,
	mesDoInstante,
	mesesDoSeletor,
	metaDigitada,
	progressoDaMeta,
	QUANTIDADE_DA_META,
	rotuloDoMes,
} from './desempenho'

describe('hub · desempenho e metas (task 73)', () => {
	/** A regra da tela e a da API são uma só: o teste lê a entidade da API. */
	it('o limite da meta é o da entidade MetaDeVenda da API', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'meta', 'entities', 'MetaDeVenda.ts'),
			'utf-8',
		)
		const [, minimo, maximo] = fonte.match(/QUANTIDADE_DA_META = \{ minimo: (\d+), maximo: (\d+) \}/) ?? []
		expect([Number(minimo), Number(maximo)]).toEqual([QUANTIDADE_DA_META.minimo, QUANTIDADE_DA_META.maximo])
	})

	it('o mês de um instante é o de Fortaleza, como na API', () => {
		expect(mesDoInstante(new Date('2026-10-01T02:59:59Z'))).toBe('2026-09')
		expect(mesDoInstante(new Date('2026-10-01T03:00:00Z'))).toBe('2026-10')
	})

	it('escreve o mês por extenso', () => {
		expect(rotuloDoMes('2026-09')).toBe('setembro de 2026')
		expect(rotuloDoMes('2027-01')).toBe('janeiro de 2027')
	})

	it('o seletor vai de onze meses antes ao mês seguinte, do mais novo ao mais velho', () => {
		const meses = mesesDoSeletor('2026-09')
		expect(meses).toHaveLength(13)
		expect(meses[0]).toEqual({ id: '2026-10', rotulo: 'outubro de 2026' })
		expect(meses[1]).toEqual({ id: '2026-09', rotulo: 'setembro de 2026' })
		expect(meses.at(-1)).toEqual({ id: '2025-10', rotulo: 'outubro de 2025' })
	})

	/** A mesma regra da entidade: o mês que já acabou não muda de meta. */
	it('o mês corrente e os seguintes estão abertos; o que acabou, não', () => {
		const agora = new Date('2026-09-30T23:30:00-03:00')
		expect(mesAberto('2026-09', agora)).toBe(true)
		expect(mesAberto('2026-10', agora)).toBe(true)
		expect(mesAberto('2026-08', agora)).toBe(false)
		expect(mesAberto('2025-12', agora)).toBe(false)
	})

	it('a meta digitada: inteiro de 1 a 999; vazio tira a meta', () => {
		expect(metaDigitada('4')).toEqual({ quantidade: 4 })
		expect(metaDigitada(' 12 ')).toEqual({ quantidade: 12 })
		expect(metaDigitada('')).toEqual({ quantidade: null })
		for (const texto of ['0', '1000', '2,5', '-1', 'três']) {
			expect(metaDigitada(texto)).toEqual({ erro: 'A meta vai de 1 a 999 vendas.' })
		}
	})

	it('o progresso diz as vendas contra a meta, ou só as vendas sem meta', () => {
		expect(progressoDaMeta(3, 4)).toEqual({ texto: '3 de 4 · 75%', batida: false })
		expect(progressoDaMeta(5, 4)).toEqual({ texto: '5 de 4 · 125%', batida: true })
		expect(progressoDaMeta(0, 4)).toEqual({ texto: '0 de 4 · 0%', batida: false })
		expect(progressoDaMeta(2, null)).toEqual({ texto: '2 · sem meta', batida: false })
	})

	it('o caminho da leitura leva o mês', () => {
		expect(caminhoDoDesempenho('2026-09')).toBe('/hub/gerente/desempenho?mes=2026-09')
	})

	it('os erros da meta em português', () => {
		expect(mensagemDoErroDaMeta(new ErroDaApi(422, 'META_DE_MES_ENCERRADO'))).toBe(
			'Este mês já acabou, e a meta dele não muda mais.',
		)
		expect(mensagemDoErroDaMeta(new ErroDaApi(409, 'CORRETOR_INATIVO'))).toBe(
			'Este corretor foi desativado e não recebe meta nova.',
		)
		expect(mensagemDoErroDaMeta(new ErroDaApi(409, 'META_ALTERADA_POR_OUTRO'))).toBe(
			'Outra pessoa mudou esta meta agora. Confira o valor atual antes de salvar.',
		)
	})
})
