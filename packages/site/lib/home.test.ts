import { describe, expect, it } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { COMO_FUNCIONA } from './conteudo'
import { DUVIDAS } from './duvidas'
import { emDoisTons, HOME } from './home'

const tons = [
	HOME.hero.titulo,
	HOME.porQue.texto,
	HOME.empreendimentos.titulo,
	HOME.passos.titulo,
	HOME.quemAtende.titulo,
	HOME.depoimentos.titulo,
	HOME.duvidas.titulo,
]

describe('HOME', () => {
	it('toda frase em dois tons tem as duas partes', () => {
		for (const t of tons) {
			expect(t.forte.trim().length).toBeGreaterThan(0)
			expect(t.suave.trim().length).toBeGreaterThan(0)
		}
	})

	it('os passos são os mesmos três de /como-funciona, na mesma ordem', () => {
		expect(HOME.passos.itens.map(p => p.forte)).toEqual(COMO_FUNCIONA.passos.map(p => p.titulo))
	})

	it('a home mostra quatro dúvidas, todas tiradas de /duvidas', () => {
		expect(HOME.duvidas.itens).toHaveLength(4)
		for (const d of HOME.duvidas.itens) expect(DUVIDAS).toContain(d)
	})

	it('os depoimentos têm id único e texto', () => {
		const ids = HOME.depoimentos.itens.map(d => d.id)
		expect(new Set(ids).size).toBe(ids.length)
		for (const d of HOME.depoimentos.itens) expect(d.texto.length).toBeGreaterThan(20)
	})

	it('as imagens do hero e do por que existem em public/', () => {
		for (const caminho of [HOME.hero.ceu, HOME.hero.nuvens, HOME.hero.predio, HOME.porQue.foto]) {
			expect(existsSync(join(import.meta.dir, '..', 'public', caminho))).toBe(true)
		}
	})
})

describe('emDoisTons', () => {
	it('parte no fim do forte e tira o espaço do meio', () => {
		expect(emDoisTons('Como funciona', 'Como')).toEqual({ forte: 'Como', suave: 'funciona' })
	})

	it('recusa um forte que não é o começo do texto', () => {
		expect(() => emDoisTons('Como funciona', 'Onde')).toThrow()
	})
})
