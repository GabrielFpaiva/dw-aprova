import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockAnotacaoRepository } from '@anotacao/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import {
	CONDUCAO,
	comoCorrespondente,
	comoCorretor,
	comoGerente,
	comoOutroCorretor,
	montarCenario,
} from '@test/support/conducao'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import { AnotarEtapa } from './AnotarEtapa'

const TEXTO = 'Cliente vai juntar o 13º para a entrada'

/** Um correspondente que não é o da negociação do cenário. */
const comoOutroCorrespondente: ExecutionContext = {
	usuario: {
		id: '0c3e5a71-2b4d-4f86-9a17-5d6e8f9a0b12',
		email: 'outro-c@dw.com',
		papel: Papel.CORRESPONDENTE,
	},
}

describe('AnotarEtapa · a etapa personalizada na linha do tempo', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>
	let anotacoes: MockAnotacaoRepository

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		c = await montarCenario()
		anotacoes = new MockAnotacaoRepository()
	})

	const anotar = (ctx: ExecutionContext = comoCorretor, texto = TEXTO) =>
		new AnotarEtapa(c.negociacoes, anotacoes).execute({ id: c.negociacaoId, texto }, ctx)

	it('o corretor anota: a anotação fica com o autor, o papel e a hora', async () => {
		const saida = await anotar()

		const [gravada] = await anotacoes.daNegociacao(c.negociacaoId)
		expect(gravada).toBeDefined()
		expect(saida).toEqual({ id: gravada?.id.value as string, em: gravada?.em as Date })
		expect([gravada?.texto, gravada?.autorId.value, gravada?.autorPapel]).toEqual([
			TEXTO,
			CONDUCAO.CORRETOR,
			Papel.CORRETOR,
		])
	})

	it('o correspondente da negociação também anota', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)

		await anotar(comoCorrespondente, 'Banco pediu a certidão atualizada')

		const [gravada] = await anotacoes.daNegociacao(c.negociacaoId)
		expect([gravada?.autorId.value, gravada?.autorPapel]).toEqual([
			CONDUCAO.CORRESPONDENTE,
			Papel.CORRESPONDENTE,
		])
	})

	it('não troca nem pula a etapa oficial', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)

		await anotar()

		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
		)
	})

	/**
	 * Como a observação do lead (#169): o texto livre fica na tabela, que tem dono e regra de acesso;
	 * a auditoria guarda o id e o tamanho, e não o texto, que pode carregar dado pessoal.
	 */
	it('deixa um evento de auditoria na negociação, com o id e o tamanho, sem o texto', async () => {
		const { id } = await anotar()

		const eventos = await eventosDe('anotar_etapa')
		expect(eventos).toHaveLength(1)
		expect(eventos[0]).toMatchObject({
			autorId: CONDUCAO.CORRETOR,
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { anotacaoId: id, caracteres: TEXTO.length },
		})
		expect(JSON.stringify(eventos[0]?.dados)).not.toContain('13º')
	})

	it('apara e junta os espaços antes de contar e de gravar', async () => {
		await anotar(comoCorretor, `  ${TEXTO}\n\n  `)

		expect((await anotacoes.daNegociacao(c.negociacaoId))[0]?.texto).toBe(TEXTO)
	})

	/**
	 * Review do Codex na #179: o schema contava o texto cru, e o que passa de 140 só por espaços no meio
	 * (que a entidade e o diálogo juntam) voltava ENTRADA_INVALIDA. O limite vale depois de normalizar.
	 */
	it('conta depois de juntar os espaços do meio, como a entidade e o diálogo', async () => {
		await anotar(comoCorretor, `a${' '.repeat(150)}b`)

		expect((await anotacoes.daNegociacao(c.negociacaoId))[0]?.texto).toBe('a b')
		expect(await erroDe(anotar(comoCorretor, `a${' '.repeat(150)}`))).toBeInstanceOf(ZodError)
	})

	/** Review independente da #179: o zod, a entidade e o `CHECK` contam um emoji como um caractere. */
	it('140 emojis passam, e o evento conta 140 caracteres; 141 e um só não passam', async () => {
		await anotar(comoCorretor, '👍'.repeat(140))

		expect((await eventosDe('anotar_etapa'))[0]?.dados).toMatchObject({ caracteres: 140 })
		expect(await erroDe(anotar(comoCorretor, '👍'.repeat(141)))).toBeInstanceOf(ZodError)
		expect(await erroDe(anotar(comoCorretor, '👍'))).toBeInstanceOf(ZodError)
	})

	it('texto em branco, de um caractere ou acima de 140 é recusado na entrada', async () => {
		expect(await erroDe(anotar(comoCorretor, '   '))).toBeInstanceOf(ZodError)
		expect(await erroDe(anotar(comoCorretor, ' a '))).toBeInstanceOf(ZodError)
		expect(await erroDe(anotar(comoCorretor, 'a'.repeat(141)))).toBeInstanceOf(ZodError)
		expect(await anotar(comoCorretor, ` ${'a'.repeat(140)} `)).toBeDefined()
	})

	it('fora do alcance é 404: outro corretor e o correspondente de outra negociação', async () => {
		expect((await erroDe(anotar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect((await erroDe(anotar(comoOutroCorrespondente))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect(await anotacoes.daNegociacao(c.negociacaoId)).toHaveLength(0)
	})

	it('o Gerente lê, não anota', async () => {
		expect((await erroDe(anotar(comoGerente))).code).toBe('NAO_AUTORIZADO')
		expect(await eventosDe('anotar_etapa')).toHaveLength(0)
	})

	it('negociação encerrada não recebe anotação', async () => {
		const n = await c.negociacoes.findById(c.negociacaoId)
		n?.cancelar('cliente desistiu', 30)
		if (n) await c.negociacoes.save(n)

		expect((await erroDe(anotar())).code).toBe('NEGOCIACAO_ENCERRADA')
		expect(await anotacoes.daNegociacao(c.negociacaoId)).toHaveLength(0)
	})
})
