import { describe, expect, it } from 'bun:test'
import { ETAPAS_ENCERRADAS, etapaNegociacao } from '@shared/db/drizzle/schema'
import { ETAPAS_TERMINAIS, EtapaNegociacao } from './EtapaNegociacao'

/**
 * Domínio e schema falam da mesma negociação encerrada: `ETAPAS_TERMINAIS` decide o que a
 * entidade considera vivo, `ETAPAS_ENCERRADAS` decide o que os índices únicos parciais
 * excluem — e é o que o módulo `cliente` pergunta ao consultar a tabela, já que ele não
 * importa `@negociacao/*`. Duas listas com o mesmo significado divergem em silêncio: o
 * correspondente seguiria alcançando o cliente de uma venda que já acabou.
 */
describe('EtapaNegociacao', () => {
	it('as etapas terminais do domínio são as que o schema trata como encerradas', () => {
		const terminais: string[] = [...ETAPAS_TERMINAIS]
		const encerradas: string[] = [...ETAPAS_ENCERRADAS]

		expect(terminais.sort()).toEqual(encerradas.sort())
	})

	it('o enum do domínio e o do banco têm as mesmas etapas', () => {
		const doDominio: string[] = Object.values(EtapaNegociacao)
		const doBanco: string[] = [...etapaNegociacao.enumValues]

		expect(doDominio.sort()).toEqual(doBanco.sort())
	})
})
