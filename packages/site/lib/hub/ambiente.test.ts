import { describe, expect, it } from 'bun:test'
import { ehProducao } from './ambiente'

describe('hub · ambiente', () => {
	it('só produção é produção', () => {
		expect(ehProducao('production')).toBe(true)
		expect(ehProducao('preview')).toBe(false)
		expect(ehProducao('development')).toBe(false)
	})
	it('sem a variável (o local) não é produção', () => expect(ehProducao(undefined)).toBe(false))
})
