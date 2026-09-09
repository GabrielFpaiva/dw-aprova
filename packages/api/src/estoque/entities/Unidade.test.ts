import { describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { BaseError } from '@shared/types/BaseError'
import { Unidade, type UnidadeProps } from './Unidade'

const EMPREENDIMENTO_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const UNIDADE_ID = '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60'

const nova = () =>
	Unidade.criar({
		empreendimentoId: EMPREENDIMENTO_ID,
		bloco: 'A',
		numero: '101',
		andar: 1,
		planta: 'Tipo 2Q',
		quartos: 2,
		metragem: 48.5,
		valor: '210000.00',
	})

const emNegociacao = () => {
	const u = nova()
	u.entrarEmNegociacao()
	return u
}

const reservada = () => {
	const u = emNegociacao()
	u.reservar()
	return u
}

const vendida = () => {
	const u = reservada()
	u.vender()
	return u
}

describe('Unidade', () => {
	describe('criar', () => {
		it('nasce disponível', () => {
			expect(nova().estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('nasce sem motivo de bloqueio', () => {
			expect(nova().motivoBloqueio).toBeNull()
		})

		it('guarda o empreendimento a que pertence', () => {
			expect(nova().empreendimentoId.value).toBe(EMPREENDIMENTO_ID)
		})
	})

	describe('caminho até a venda', () => {
		it('disponível entra em negociação', () => {
			expect(emNegociacao().estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('em negociação vira reservada', () => {
			expect(reservada().estado).toBe(EstadoUnidade.RESERVADA)
		})

		it('reservada vira vendida', () => {
			expect(vendida().estado).toBe(EstadoUnidade.VENDIDA)
		})

		it('não reserva unidade que não está em negociação', () => {
			expect(() => nova().reservar()).toThrow(BaseError)
		})

		it('não vende unidade que não está reservada', () => {
			expect(() => emNegociacao().vender()).toThrow(BaseError)
		})

		it('não entra em negociação duas vezes', () => {
			expect(() => emNegociacao().entrarEmNegociacao()).toThrow(BaseError)
		})
	})

	describe('cancelamento devolve ao estoque', () => {
		it('em negociação volta a disponível', () => {
			const u = emNegociacao()
			u.cancelarNegociacao()
			expect(u.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('reservada volta a disponível', () => {
			const u = reservada()
			u.cancelarNegociacao()
			expect(u.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('não cancela o que nunca entrou em negociação', () => {
			expect(() => nova().cancelarNegociacao()).toThrow(BaseError)
		})
	})

	// VENDIDA é o fim da linha. Sair dela significaria duas famílias na mesma unidade.
	describe('vendida é terminal', () => {
		it.each([
			['entrarEmNegociacao', (u: Unidade) => u.entrarEmNegociacao()],
			['reservar', (u: Unidade) => u.reservar()],
			['vender', (u: Unidade) => u.vender()],
			['cancelarNegociacao', (u: Unidade) => u.cancelarNegociacao()],
			['bloquear', (u: Unidade) => u.bloquear('qualquer motivo')],
			['liberar', (u: Unidade) => u.liberar()],
		])('recusa %s', (_nome, acao) => {
			expect(() => acao(vendida())).toThrow(BaseError)
		})
	})

	describe('bloqueio administrativo', () => {
		it('bloqueia unidade disponível', () => {
			const u = nova()
			u.bloquear('erro de cadastro na metragem')
			expect(u.estado).toBe(EstadoUnidade.BLOQUEADA)
		})

		it('guarda o motivo do bloqueio', () => {
			const u = nova()
			u.bloquear('erro de cadastro na metragem')
			expect(u.motivoBloqueio).toBe('erro de cadastro na metragem')
		})

		it('exige motivo', () => {
			expect(() => nova().bloquear('')).toThrow(BaseError)
		})

		it('não aceita motivo só de espaço', () => {
			expect(() => nova().bloquear('   ')).toThrow(BaseError)
		})

		it('liberar devolve a unidade ao estoque', () => {
			const u = nova()
			u.bloquear('erro de cadastro')
			u.liberar()
			expect(u.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('liberar limpa o motivo', () => {
			const u = nova()
			u.bloquear('erro de cadastro')
			u.liberar()
			expect(u.motivoBloqueio).toBeNull()
		})

		// Bloquear no meio de uma negociação esconderia a unidade sem desfazer o
		// compromisso com o cliente. Cancela primeiro, aí bloqueia.
		it('não bloqueia unidade em negociação', () => {
			expect(() => emNegociacao().bloquear('motivo qualquer')).toThrow(BaseError)
		})

		it('não bloqueia unidade reservada', () => {
			expect(() => reservada().bloquear('motivo qualquer')).toThrow(BaseError)
		})

		it('não libera unidade que não está bloqueada', () => {
			expect(() => nova().liberar()).toThrow(BaseError)
		})
	})

	describe('transição inválida diz de onde para onde', () => {
		it('leva origem e destino no erro', () => {
			try {
				nova().vender()
			} catch (erro) {
				expect((erro as BaseError).code).toBe('TRANSICAO_DE_UNIDADE_INVALIDA')
				expect((erro as BaseError).details).toMatchObject({
					de: EstadoUnidade.DISPONIVEL,
					para: EstadoUnidade.VENDIDA,
				})
				return
			}
			throw new Error('vender() de DISPONIVEL não lançou')
		})
	})

	describe('restore recusa linha corrompida', () => {
		const props = (over: Partial<UnidadeProps> = {}): UnidadeProps => ({
			id: UNIDADE_ID,
			empreendimentoId: EMPREENDIMENTO_ID,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: 'Tipo 2Q',
			quartos: 2,
			metragem: 48.5,
			valor: '210000.00',
			estado: EstadoUnidade.DISPONIVEL,
			motivoBloqueio: null,
			...over,
		})

		const esperaCorrompida = (over: Partial<UnidadeProps>) => {
			try {
				Unidade.restore(props(over))
			} catch (erro) {
				expect((erro as BaseError).code).toBe('UNIDADE_CORROMPIDA')
				return
			}
			throw new Error('restore aceitou props corrompida')
		}

		it('recusa estado que não existe', () => {
			esperaCorrompida({ estado: 'DOADA' as EstadoUnidade })
		})

		it('recusa bloqueada sem motivo', () => {
			esperaCorrompida({ estado: EstadoUnidade.BLOQUEADA, motivoBloqueio: null })
		})

		it('recusa motivo de bloqueio em unidade não bloqueada', () => {
			esperaCorrompida({ estado: EstadoUnidade.DISPONIVEL, motivoBloqueio: 'sobrou do bloqueio anterior' })
		})

		it('aceita a linha íntegra', () => {
			expect(Unidade.restore(props()).estado).toBe(EstadoUnidade.DISPONIVEL)
			expect(
				Unidade.restore(props({ estado: EstadoUnidade.BLOQUEADA, motivoBloqueio: 'erro de cadastro' }))
					.estado,
			).toBe(EstadoUnidade.BLOQUEADA)
		})
	})
})
