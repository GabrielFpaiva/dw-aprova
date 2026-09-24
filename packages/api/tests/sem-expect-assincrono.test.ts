import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * `expect(promessa).rejects` e `.resolves` travam a bateria no bun 1.3.x quando a promessa
 * depende de E/S do `pg` (ver `tests/support/erro.ts`). Cinco testes estouravam 60 s por isso, e
 * a trava depende da versão do bun (o CI usa `latest`), então passar num lugar não prova nada. A
 * proibição é verificada aqui, e não deixada à memória de quem escreve o próximo teste.
 */
// Montada em partes para este arquivo não casar consigo mesmo; comentário que cita o matcher sem
// encadear outro (`.rejects` seguido de crase) não conta. Aceita espaço em volta do ponto e o
// acesso por colchete (`.rejects['toThrow']`).
const ASSINCRONO = new RegExp([String.raw`\)\s*\.\s*(?:rej`, 'ects|res', String.raw`olves)\s*[.[]`].join(''))

describe('testes da api', () => {
	it('não esperam promessa por expect().rejects/.resolves — usam erroDe ou await', () => {
		const raiz = join(import.meta.dir, '..')
		const ofensores = [...new Bun.Glob('{src,tests}/**/*.test.ts').scanSync(raiz)]
			.filter(arquivo => ASSINCRONO.test(readFileSync(join(raiz, arquivo), 'utf8')))
			.map(arquivo => arquivo.replaceAll('\\', '/'))
			.sort()

		expect(ofensores).toEqual([])
	})
})
