import { describe, expect, it } from 'bun:test'
import { SITUACOES_NAO_VIVAS, situacaoDocumento } from '@shared/db/drizzle/schema'
import { SITUACOES_VIVAS, SituacaoDocumento } from './SituacaoDocumento'

/**
 * `SITUACOES_VIVAS` e o índice único parcial `documento_tipo_vivo_unico` (Task 3/4) dizem a
 * mesma coisa: o que ocupa a vaga do tipo é tudo que não é `DEVOLVIDO`. Duas listas com o
 * mesmo significado divergem em silêncio — uma situação nova entra no enum, o índice não é
 * atualizado, e a tabela passa a aceitar um segundo anexo por cima de um documento que já
 * devia bloquear a vaga.
 *
 * A primeira metade prova a partição dentro do domínio. As duas últimas comparam contra o
 * schema Drizzle, no mesmo espírito de `negociacao/enums/EtapaNegociacao.test.ts`.
 */
describe('SituacaoDocumento', () => {
	/**
	 * Antes este teste somava o literal `'DEVOLVIDO'` às vivas. Com `ABANDONADO` isso passaria a
	 * mentir, então a partição é provada contra a lista do schema — que é de onde o predicado do
	 * índice parcial sai. Assim, acrescentar uma situação sem classificá-la quebra aqui.
	 */
	it('SITUACOES_VIVAS e SITUACOES_NAO_VIVAS particionam o enum — nada sobra, nada falta', () => {
		const vivas = [...SITUACOES_VIVAS]
		const naoVivas: string[] = [...SITUACOES_NAO_VIVAS]
		const todas = Object.values(SituacaoDocumento)

		expect(vivas.filter(viva => naoVivas.includes(viva))).toEqual([])
		expect([...vivas, ...naoVivas].sort()).toEqual([...todas].sort())
	})

	it('as situações que o domínio não considera vivas são as que o schema exclui do índice', () => {
		const todas = Object.values(SituacaoDocumento)
		const naoVivasDoDominio: string[] = todas.filter(situacao => !SITUACOES_VIVAS.has(situacao))
		const naoVivasDoSchema: string[] = [...SITUACOES_NAO_VIVAS]

		expect(naoVivasDoDominio.sort()).toEqual(naoVivasDoSchema.sort())
	})

	it('o enum do domínio e o do banco têm as mesmas situações', () => {
		const doDominio: string[] = Object.values(SituacaoDocumento)
		const doBanco: string[] = [...situacaoDocumento.enumValues]

		expect(doDominio.sort()).toEqual(doBanco.sort())
	})
})
