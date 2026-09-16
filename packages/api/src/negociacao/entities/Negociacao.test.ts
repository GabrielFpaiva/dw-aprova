import { describe, expect, it } from 'bun:test'
import { EtapaNegociacao } from '@negociacao/enums'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { Negociacao } from './Negociacao'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const OUTRA_UNIDADE = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const INTERESSE = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'

const nova = (correspondenteId: string | null = CORRESPONDENTE) =>
	Negociacao.criar({
		clienteId: CLIENTE,
		unidadeId: UNIDADE,
		corretorId: CORRETOR,
		interesseId: INTERESSE,
		correspondenteId,
	})

describe('Negociacao', () => {
	it('nasce INICIADA e ativa', () => {
		const negociacao = nova()

		expect(negociacao.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(negociacao.estaAtiva).toBe(true)
		expect(negociacao.encerradaEm).toBeNull()
	})

	/** Sem correspondente disponível a venda não para: ela entra na fila do administrador. */
	it('nasce sem correspondente quando não havia nenhum disponível', () => {
		expect(nova(null).correspondenteId).toBeNull()
	})

	it('avança um passo por vez até a entrega', () => {
		const negociacao = nova()

		negociacao.avancar()
		expect(negociacao.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		negociacao.avancar()
		expect(negociacao.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		negociacao.avancar()
		expect(negociacao.etapa).toBe(EtapaNegociacao.IMOVEL_ENTREGUE)
	})

	it('a entrega encerra a negociação e carimba a data', () => {
		const negociacao = nova()
		negociacao.avancar()
		negociacao.avancar()
		negociacao.avancar()

		expect(negociacao.estaAtiva).toBe(false)
		expect(negociacao.encerradaEm).toBeInstanceOf(Date)
	})

	it('não avança depois de entregue', () => {
		const negociacao = nova()
		negociacao.avancar()
		negociacao.avancar()
		negociacao.avancar()

		const { error } = tryCatch(() => negociacao.avancar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('cancela de qualquer etapa ativa, com motivo e data', () => {
		const negociacao = nova()
		negociacao.avancar()

		negociacao.cancelar('cliente desistiu da compra')

		expect(negociacao.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect(negociacao.motivoEncerramento).toBe('cliente desistiu da compra')
		expect(negociacao.encerradaEm).toBeInstanceOf(Date)
	})

	/** Fila de decisões sem motivo é lista que ninguém explica um mês depois. */
	it('cancelar exige motivo não vazio', () => {
		const { error } = tryCatch(() => nova().cancelar('   '))

		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
	})

	it('não cancela o que já acabou', () => {
		const negociacao = nova()
		negociacao.cancelar('desistiu')

		const { error } = tryCatch(() => negociacao.cancelar('de novo'))

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('troca a unidade enquanto está ativa', () => {
		const negociacao = nova()

		negociacao.trocarUnidade(OUTRA_UNIDADE)

		expect(negociacao.unidadeId.value).toBe(OUTRA_UNIDADE)
	})

	it('não troca a unidade de negociação encerrada', () => {
		const negociacao = nova()
		negociacao.cancelar('desistiu')

		const { error } = tryCatch(() => negociacao.trocarUnidade(OUTRA_UNIDADE))

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('atribui correspondente a quem estava sem', () => {
		const negociacao = nova(null)

		negociacao.atribuirCorrespondente(CORRESPONDENTE)

		expect(negociacao.correspondenteId?.value).toBe(CORRESPONDENTE)
	})

	it('restore recusa etapa terminal sem data e ativa com data', () => {
		const base = {
			id: '11111111-1111-4111-8111-111111111111',
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
			motivoEncerramento: null,
		}

		const semData = tryCatch(() =>
			Negociacao.restore({ ...base, etapa: EtapaNegociacao.IMOVEL_ENTREGUE, encerradaEm: null }),
		)
		expect((semData.error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')

		const comData = tryCatch(() =>
			Negociacao.restore({ ...base, etapa: EtapaNegociacao.INICIADA, encerradaEm: new Date() }),
		)
		expect((comData.error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
	})

	/**
	 * Cancelada sem motivo é o caso que mais dói na tela: o Hub mostra "cancelada" e ninguém
	 * no time consegue dizer por quê.
	 */
	it('restore recusa cancelada sem motivo', () => {
		const { error } = tryCatch(() =>
			Negociacao.restore({
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				etapa: EtapaNegociacao.CANCELADA,
				encerradaEm: new Date(),
				motivoEncerramento: null,
			}),
		)

		expect((error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
	})
})
