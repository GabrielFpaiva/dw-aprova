import { describe, expect, it } from 'bun:test'
import { SITUACOES_VIVAS, SituacaoDocumento } from './SituacaoDocumento'

/**
 * `SITUACOES_VIVAS` e o índice único parcial `documento_tipo_vivo_unico` (Task 3) dizem a
 * mesma coisa: o que ocupa a vaga do tipo é tudo que não é `DEVOLVIDO`. Duas listas com o
 * mesmo significado divergem em silêncio — uma situação nova entra no enum, o índice não é
 * atualizado, e a tabela passa a aceitar um segundo anexo por cima de um documento que já
 * devia bloquear a vaga.
 *
 * Esta metade prova a partição dentro do domínio. A Task 3 estende este arquivo com o teste
 * que compara contra o enum do schema Drizzle, no mesmo espírito de
 * `negociacao/enums/EtapaNegociacao.test.ts`.
 */
describe('SituacaoDocumento', () => {
	it('SITUACOES_VIVAS e o literal DEVOLVIDO particionam o enum — nada sobra, nada falta', () => {
		const vivas = [...SITUACOES_VIVAS]
		const todas = Object.values(SituacaoDocumento)

		expect(vivas).not.toContain('DEVOLVIDO')
		expect([...vivas, 'DEVOLVIDO'].sort()).toEqual([...todas].sort())
	})
})
