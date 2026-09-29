import { describe, expect, it } from 'bun:test'
import {
	DURACAO_MAXIMA_S,
	ENTRADA_DO_AVISO,
	ENTRADA_DO_CORPO,
	MOVIMENTO_DO_CARTAO,
	MOVIMENTO_DO_FUNDO,
	semDeslize,
	TRANSICAO_DO_SUBLINHADO,
	vezDaTroca,
} from './movimento'

/** As durações de um movimento, a de entrada e a de saída. */
function duracoes(movimento: { transition?: { duration?: number }; exit?: unknown }): number[] {
	const saida = (movimento.exit as { transition?: { duration?: number } } | undefined)?.transition?.duration
	return [movimento.transition?.duration, saida].filter((d): d is number => d !== undefined)
}

/** Supertask de 29/09, A8 · a regra: nenhuma animação passa de 250 ms, nem as molas de antes. */
describe('hub · os movimentos do Hub', () => {
	it('toda entrada e saída dura até 250 ms e tem duração fixa, sem mola', () => {
		for (const movimento of [ENTRADA_DO_CORPO, MOVIMENTO_DO_FUNDO, MOVIMENTO_DO_CARTAO, ENTRADA_DO_AVISO]) {
			const ds = duracoes(movimento)
			expect(ds.length).toBeGreaterThan(0)
			for (const d of ds) expect(d).toBeLessThanOrEqual(DURACAO_MAXIMA_S)
			expect((movimento.transition as { type?: string }).type).not.toBe('spring')
		}
		expect(TRANSICAO_DO_SUBLINHADO.duration).toBeLessThanOrEqual(DURACAO_MAXIMA_S)
	})

	it('o corpo entra com um fade e 8 px de deslize, em 180 ms', () => {
		expect(ENTRADA_DO_CORPO.initial).toEqual({ opacity: 0, y: 8 })
		expect(ENTRADA_DO_CORPO.transition.duration).toBe(0.18)
	})

	it('o diálogo e o fundo saem animados', () => {
		expect(MOVIMENTO_DO_FUNDO.exit).toMatchObject({ opacity: 0 })
		expect(MOVIMENTO_DO_CARTAO.exit).toMatchObject({ opacity: 0 })
	})
})

/**
 * Com o movimento reduzido, o `motion` não anima o deslize, mas pinta o primeiro quadro na posição
 * do `initial` e a saída pula para a do `exit`: 12 px de pulo, num quadro. Sem deslize, sobra o fade.
 */
describe('hub · o movimento sem deslize', () => {
	it('tira o deslize e o zoom da entrada e da saída, e mantém o fade e a duração', () => {
		const m = semDeslize(MOVIMENTO_DO_CARTAO)
		expect(m.initial).toEqual({ opacity: 0 })
		expect(m.animate).toEqual({ opacity: 1 })
		expect(m.exit).toEqual({
			opacity: 0,
			transition: { duration: 0.14, ease: MOVIMENTO_DO_CARTAO.exit.transition.ease },
		})
		expect(m.transition).toBe(MOVIMENTO_DO_CARTAO.transition)
	})

	it('o corpo, sem saída, só esmaece ao entrar', () => {
		const m = semDeslize(ENTRADA_DO_CORPO)
		expect(m.initial).toEqual({ opacity: 0 })
		expect('exit' in m).toBe(false)
	})
})

/**
 * A troca que anima (a aba, o selo, o indicador, o próximo passo): a primeira montagem é a vez 0 e
 * não anima; cada valor novo é uma vez nova; reler o mesmo valor não conta.
 */
describe('hub · a vez da troca', () => {
	it('o mesmo valor fica na mesma vez', () => {
		const inicio = { chave: 'EM_REVISAO', vez: 0 }
		expect(vezDaTroca(inicio, 'EM_REVISAO')).toBe(inicio)
	})

	it('um valor novo é a vez seguinte', () => {
		expect(vezDaTroca({ chave: 'EM_REVISAO', vez: 0 }, 'APROVADO')).toEqual({ chave: 'APROVADO', vez: 1 })
		expect(vezDaTroca({ chave: 'APROVADO', vez: 1 }, 'EM_REVISAO')).toEqual({ chave: 'EM_REVISAO', vez: 2 })
	})
})
