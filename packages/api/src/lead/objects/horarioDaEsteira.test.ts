import { describe, expect, it } from 'bun:test'
import { dentroDoHorario, minutosNoHorario } from './horarioDaEsteira'
import { REGRAS_DA_ESTEIRA_PADRAO } from './RegrasDaEsteira'

/** A hora de João Pessoa (-03:00), para os testes lerem como a pessoa lê. */
const em = (texto: string) => new Date(`${texto}-03:00`)
const horario = REGRAS_DA_ESTEIRA_PADRAO

describe('horário da esteira · das 8 h às 20 h, todos os dias', () => {
	it('8h em ponto está dentro; 20h em ponto já está fora', () => {
		expect(dentroDoHorario(em('2026-12-10T08:00:00'), horario)).toBe(true)
		expect(dentroDoHorario(em('2026-12-10T19:59:59'), horario)).toBe(true)
		expect(dentroDoHorario(em('2026-12-10T20:00:00'), horario)).toBe(false)
		expect(dentroDoHorario(em('2026-12-10T07:59:59'), horario)).toBe(false)
	})

	it('a madrugada está fora, inclusive no domingo (o domingo é dia como os outros)', () => {
		expect(dentroDoHorario(em('2026-12-13T03:00:00'), horario)).toBe(false)
		expect(dentroDoHorario(em('2026-12-13T10:00:00'), horario)).toBe(true)
	})

	it('o horário vem das regras: mudar o número muda o horário', () => {
		expect(dentroDoHorario(em('2026-12-10T21:00:00'), { abreAs: 7, fechaAs: 22 })).toBe(true)
	})
})

describe('minutos no horário · o relógio da cobrança', () => {
	it('dentro do horário, conta o relógio', () => {
		expect(minutosNoHorario(em('2026-12-10T10:00:00'), em('2026-12-10T11:00:00'), horario)).toBe(60)
	})

	it('aceito às 19h50: 10 minutos até as 20h, nada de noite, e volta a contar às 8h', () => {
		const aceite = em('2026-12-10T19:50:00')
		expect(minutosNoHorario(aceite, em('2026-12-10T23:00:00'), horario)).toBe(10)
		expect(minutosNoHorario(aceite, em('2026-12-11T07:59:00'), horario)).toBe(10)
		expect(minutosNoHorario(aceite, em('2026-12-11T08:50:00'), horario)).toBe(60)
	})

	it('aceito de noite (gerente no modo corretor, envio à mão) só começa a contar às 8h', () => {
		expect(minutosNoHorario(em('2026-12-10T22:00:00'), em('2026-12-11T09:00:00'), horario)).toBe(60)
	})

	it('atravessa mais de um dia', () => {
		expect(minutosNoHorario(em('2026-12-10T18:00:00'), em('2026-12-12T09:00:00'), horario)).toBe(
			120 + 12 * 60 + 60,
		)
	})

	it('intervalo vazio ou invertido é zero', () => {
		const t = em('2026-12-10T10:00:00')
		expect(minutosNoHorario(t, t, horario)).toBe(0)
		expect(minutosNoHorario(t, em('2026-12-10T09:00:00'), horario)).toBe(0)
	})
})
