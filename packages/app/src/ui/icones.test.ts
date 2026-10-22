import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dir, '..')
const arquivos = (d: string): string[] =>
	readdirSync(d, { withFileTypes: true }).flatMap(e =>
		e.isDirectory() ? arquivos(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : [],
	)

/** Task 110: os ícones do app são Phosphor (preenchidos e arredondados). O Lucide só sobra na barra de status de mentira das stories. */
describe('ícones', () => {
	it('nenhum arquivo do app importa o Lucide, fora a barra de status das stories', () => {
		const com = arquivos(dir)
			.filter(f => !f.endsWith('icones.test.ts'))
			.filter(f => readFileSync(f, 'utf8').includes("from 'lucide-react'"))
			.map(f => f.slice(dir.length + 1))
		expect(com).toEqual(['ui/BarraDeStatusDeMentira.tsx'])
	})
})
