import { describe, expect, it } from 'bun:test'
import { querMovimento, SCRIPT_DE_MOVIMENTO } from './movimento'

describe('querMovimento', () => {
	it('anima por padrão e para com o movimento reduzido do sistema', () => {
		expect(querMovimento('', false)).toEqual({ ligar: true, forcar: false })
		expect(querMovimento('', true)).toEqual({ ligar: false, forcar: false })
	})

	it('?motion=1 força mesmo com o movimento reduzido, e ?motion=0 desliga', () => {
		expect(querMovimento('?motion=1', true)).toEqual({ ligar: true, forcar: true })
		expect(querMovimento('?motion=0', false)).toEqual({ ligar: false, forcar: false })
		expect(querMovimento('?x=1&motion=0', false).ligar).toBe(false)
	})
})

describe('SCRIPT_DE_MOVIMENTO', () => {
	// roda o script num documento de mentira, nos três casos que o querMovimento decide
	const rodar = (busca: string, reduzido: boolean) => {
		const classes = new Set<string>()
		const dataset: Record<string, string> = {}
		const timers: (() => void)[] = []
		const documento = {
			documentElement: {
				classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
				dataset,
			},
		}
		new Function('document', 'location', 'matchMedia', 'setTimeout', SCRIPT_DE_MOVIMENTO)(
			documento,
			{ search: busca },
			() => ({ matches: reduzido }),
			(fn: () => void) => timers.push(fn),
		)
		return { classes, dataset, timers }
	}

	it('liga a js-motion como o querMovimento manda', () => {
		for (const [busca, reduzido] of [
			['', false],
			['', true],
			['?motion=1', true],
			['?motion=0', false],
		] as const) {
			const { classes } = rodar(busca, reduzido)
			const quer = querMovimento(busca, reduzido)
			expect(classes.has('js-motion')).toBe(quer.ligar)
			expect(classes.has('forca-motion')).toBe(quer.forcar)
		}
	})

	it('sem hidratar a tempo, desiste e mostra o estado final', () => {
		const { classes, dataset, timers } = rodar('', false)
		expect(timers).toHaveLength(1)
		timers[0]()
		expect(classes.has('js-motion')).toBe(false)
		expect('motionDesistiu' in dataset).toBe(true)
	})

	it('hidratado, a classe fica', () => {
		const { classes, dataset, timers } = rodar('', false)
		dataset.motionPronto = ''
		timers[0]()
		expect(classes.has('js-motion')).toBe(true)
	})
})
