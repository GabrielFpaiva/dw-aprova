import { describe, expect, it } from 'bun:test'
import { chavesDaFila } from './filaDoCorretor'

/** Anexo B, P2 do A4: dois documentos devolvidos do mesmo cliente repetiam a chave da linha na B01. */
describe('hub · B01 a chave de cada linha da fila', () => {
	it('dois itens do mesmo tipo e cliente têm chaves diferentes', () => {
		const itens = [
			{ tipo: 'DOCUMENTO_DEVOLVIDO', clienteId: 'c1' },
			{ tipo: 'DOCUMENTO_DEVOLVIDO', clienteId: 'c1' },
			{ tipo: 'INTERESSE_NOVO', clienteId: 'c1' },
		]
		const chaves = chavesDaFila(itens)
		expect(new Set(chaves).size).toBe(3)
		expect(chaves[0]).toBe('DOCUMENTO_DEVOLVIDO:c1')
		expect(chaves[2]).toBe('INTERESSE_NOVO:c1')
	})
})
