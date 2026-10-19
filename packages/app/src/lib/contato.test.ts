import { expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { WHATSAPP_DA_DW } from './contato'

it('o WhatsApp do "Fale com a DW" é o geral da DW, o mesmo literal do site (nunca o do corretor)', () => {
	const fonte = readFileSync(join(import.meta.dir, '..', '..', '..', 'site', 'lib', 'conteudo.ts'), 'utf8')
	const doSite = /export const WHATSAPP = '([^']+)'/.exec(fonte)?.[1]
	expect(WHATSAPP_DA_DW).toBe(doSite as string)
})
