import { describe, expect, it } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { APP, TELAS } from './app'
import { COMO_FUNCIONA } from './conteudo'
import { DUVIDAS } from './duvidas'
import { emDoisTons, HOME } from './home'

const tons = [
	HOME.hero.titulo,
	APP.titulo,
	HOME.empreendimentos.titulo,
	HOME.passos.titulo,
	HOME.quemAtende.titulo,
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

	it('a foto do hero existe em public/', () => {
		for (const caminho of [HOME.hero.foto]) {
			expect(existsSync(join(import.meta.dir, '..', 'public', caminho))).toBe(true)
		}
	})
})

describe('APP', () => {
	it('cada coisa que o app faz tem título, texto e uma tela que existe em public/', () => {
		expect(APP.itens).toHaveLength(3)
		for (const item of APP.itens) {
			expect(item.titulo.length).toBeGreaterThan(0)
			expect(item.texto.length).toBeGreaterThan(20)
			expect(item.tela.alt.length).toBeGreaterThan(20)
		}
		for (const tela of Object.values(TELAS)) {
			expect(existsSync(join(import.meta.dir, '..', 'public', tela.src))).toBe(true)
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
