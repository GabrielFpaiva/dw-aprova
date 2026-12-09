import { expect, it } from 'bun:test'
import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'

it('o app lê os arquivos da API sem alias', () => {
	expect<string>(TelaId.EXPLORAR).toBe('13-explorar')
	expect(TERMOS_VIGENTES).toBe('2026-12.2')
})
