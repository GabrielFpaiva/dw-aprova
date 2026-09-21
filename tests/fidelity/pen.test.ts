import { describe, expect, test } from 'bun:test'
import { findNode, prune } from '../../scripts/fidelity/pen'

const doc = { children: [{ id: 'a', children: [{ id: 'b', children: [{ id: 'c' }] }] }] }

describe('pen', () => {
	test('acha nó em qualquer profundidade', () => {
		expect(findNode(doc, 'c')).toEqual({ id: 'c' })
		expect(findNode(doc, 'zz')).toBeNull()
	})

	test('prune corta a árvore e diz quantos filhos sumiram', () => {
		expect(prune(doc.children[0] as never, 0).children).toEqual(['… 1 filho(s)'] as never)
		expect(prune(doc.children[0] as never, 1).children?.[0]?.children).toEqual(['… 1 filho(s)'] as never)
	})
})
