import { describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import type { BaseError } from '@shared/types/BaseError'
import { EstadoVisita } from '@visita/enums'
import { Visita } from './Visita'

const AGORA = new Date('2026-10-01T12:00:00.000Z')
const DAQUI_A_TRES_DIAS = new Date('2026-10-04T14:00:00.000Z')

const nova = (inicioEm = DAQUI_A_TRES_DIAS, duracaoMinutos?: number) =>
	Visita.criar(
		{
			interesseId: randomUUID(),
			clienteId: randomUUID(),
			unidadeId: randomUUID(),
			corretorId: randomUUID(),
			inicioEm,
			duracaoMinutos,
			local: 'Estande de vendas, Av. Epitácio Pessoa 1200',
		},
		AGORA,
	)

const erro = (fn: () => unknown): string => {
	try {
		fn()
	} catch (e) {
		return (e as BaseError<string>).code
	}
	throw new Error('esperava erro, e nada foi lançado')
}

describe('Visita', () => {
	it('nasce AGENDADA, com uma hora de duração quando ninguém informa', () => {
		const visita = nova()

		expect(visita.estado).toBe(EstadoVisita.AGENDADA)
		expect(visita.fimEm.getTime() - visita.inicioEm.getTime()).toBe(60 * 60 * 1000)
		expect(visita.encerradaEm).toBeNull()
	})

	it('deriva o fim da duração informada', () => {
		expect(nova(DAQUI_A_TRES_DIAS, 90).fimEm.toISOString()).toBe('2026-10-04T15:30:00.000Z')
	})

	it('não nasce com início no passado', () => {
		expect(erro(() => nova(new Date('2026-09-30T10:00:00.000Z')))).toBe('VISITA_NO_PASSADO')
	})

	it('reagendar devolve o par de datas antigo e move a visita', () => {
		const visita = nova()
		const novoInicio = new Date('2026-10-06T09:00:00.000Z')

		const anterior = visita.reagendar(novoInicio, undefined, AGORA)

		expect(anterior.inicioEm.toISOString()).toBe(DAQUI_A_TRES_DIAS.toISOString())
		expect(visita.inicioEm.toISOString()).toBe(novoInicio.toISOString())
		expect(visita.estado).toBe(EstadoVisita.AGENDADA)
	})

	it('reagendar para o mesmo início e fim recusa: não é remarcação', () => {
		const visita = nova()

		expect(erro(() => visita.reagendar(DAQUI_A_TRES_DIAS, undefined, AGORA))).toBe(
			'TRANSICAO_DE_VISITA_INVALIDA',
		)
		expect(visita.inicioEm.toISOString()).toBe(DAQUI_A_TRES_DIAS.toISOString())
	})

	it('reagendar para o mesmo início mas com duração diferente vale: o fim muda de verdade', () => {
		const visita = nova()

		const anterior = visita.reagendar(DAQUI_A_TRES_DIAS, 90, AGORA)

		expect(anterior.fimEm.toISOString()).not.toBe(visita.fimEm.toISOString())
		expect(visita.fimEm.toISOString()).toBe('2026-10-04T15:30:00.000Z')
	})

	it('não reagenda para o passado nem depois de encerrada', () => {
		const visita = nova()
		expect(erro(() => visita.reagendar(new Date('2026-09-01T09:00:00.000Z'), undefined, AGORA))).toBe(
			'VISITA_NO_PASSADO',
		)

		visita.cancelar('cliente desmarcou', AGORA)
		expect(erro(() => visita.reagendar(new Date('2026-10-09T09:00:00.000Z'), undefined, AGORA))).toBe(
			'TRANSICAO_DE_VISITA_INVALIDA',
		)
	})

	it('cancelar encerra com data e motivo', () => {
		const visita = nova()
		visita.cancelar('cliente desmarcou', AGORA)

		expect(visita.estado).toBe(EstadoVisita.CANCELADA)
		expect(visita.encerradaEm).toEqual(AGORA)
		expect(visita.motivoEncerramento).toBe('cliente desmarcou')
		expect(visita.estaViva).toBe(false)
	})

	it('o desfecho só vale depois da hora marcada', () => {
		const visita = nova()
		expect(erro(() => visita.realizar(AGORA))).toBe('TRANSICAO_DE_VISITA_INVALIDA')

		const depois = new Date('2026-10-04T16:00:00.000Z')
		visita.realizar(depois)

		expect(visita.estado).toBe(EstadoVisita.REALIZADA)
		expect(visita.encerradaEm).toEqual(depois)
		expect(visita.motivoEncerramento).toBeNull()
	})

	it('a ausência é desfecho, não cancelamento', () => {
		const visita = nova()
		visita.registrarAusencia(new Date('2026-10-04T16:00:00.000Z'))

		expect(visita.estado).toBe(EstadoVisita.NAO_COMPARECEU)
		expect(visita.estaViva).toBe(false)
	})

	it('restore recusa terminal sem data de encerramento', () => {
		const base = {
			id: randomUUID(),
			interesseId: randomUUID(),
			clienteId: randomUUID(),
			unidadeId: randomUUID(),
			corretorId: null,
			inicioEm: DAQUI_A_TRES_DIAS,
			fimEm: new Date('2026-10-04T15:00:00.000Z'),
			local: 'Estande',
			observacao: null,
			motivoEncerramento: null,
		}

		expect(erro(() => Visita.restore({ ...base, estado: EstadoVisita.REALIZADA, encerradaEm: null }))).toBe(
			'VISITA_CORROMPIDA',
		)
		expect(erro(() => Visita.restore({ ...base, estado: EstadoVisita.AGENDADA, encerradaEm: AGORA }))).toBe(
			'VISITA_CORROMPIDA',
		)
	})

	it('restore recusa fim antes do início', () => {
		expect(
			erro(() =>
				Visita.restore({
					id: randomUUID(),
					interesseId: randomUUID(),
					clienteId: randomUUID(),
					unidadeId: randomUUID(),
					corretorId: null,
					estado: EstadoVisita.AGENDADA,
					inicioEm: DAQUI_A_TRES_DIAS,
					fimEm: new Date('2026-10-04T13:00:00.000Z'),
					local: 'Estande',
					observacao: null,
					encerradaEm: null,
					motivoEncerramento: null,
				}),
			),
		).toBe('VISITA_CORROMPIDA')
	})

	it('restore aceita a visita viva que o banco devolve', () => {
		const id = randomUUID()
		const visita = Visita.restore({
			id,
			interesseId: randomUUID(),
			clienteId: randomUUID(),
			unidadeId: randomUUID(),
			corretorId: null,
			estado: EstadoVisita.AGENDADA,
			inicioEm: DAQUI_A_TRES_DIAS,
			fimEm: new Date('2026-10-04T15:00:00.000Z'),
			local: 'Estande',
			observacao: null,
			encerradaEm: null,
			motivoEncerramento: null,
		})

		expect(visita.id.value).toBe(id)
		expect(visita.estaViva).toBe(true)
	})
})
