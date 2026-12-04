import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { limiteDaGuarda, MESES_DE_GUARDA } from './guarda'

describe('guarda das mensagens (D-9)', () => {
	it('são 12 meses de calendário, com a hora', () => {
		expect(MESES_DE_GUARDA).toBe(12)
		expect(limiteDaGuarda(new Date('2027-12-04T11:00:00Z'))).toEqual(new Date('2026-12-04T11:00:00Z'))
		// 29 de fevereiro não existe no ano anterior: vale o dia 28, para a mensagem de 1º de março não sair antes do prazo
		expect(limiteDaGuarda(new Date('2028-02-29T11:00:00Z'))).toEqual(new Date('2027-02-28T11:00:00Z'))
	})

	it('o arquivo não importa nada: o site lê o prazo daqui', () => {
		expect(readFileSync(join(import.meta.dir, 'guarda.ts'), 'utf8')).not.toMatch(/^\s*import\b/m)
	})
})
