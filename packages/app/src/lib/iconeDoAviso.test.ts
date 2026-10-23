import { describe, expect, it } from 'bun:test'
import { Alarm, Bell, Calendar, CalendarCheck, CalendarX, ClockClockwise } from '@phosphor-icons/react'
import { TipoLembrete } from '../../../api/src/visita/enums/TipoLembrete'
import { iconeDoAviso } from './iconeDoAviso'

/** Task 112: o ícone de cada aviso no painel do sino, pelo `tipo` que o push de visita manda (`EnviarLembreteDeVisita`). */
describe('o ícone de cada aviso', () => {
	it('cada tipo que a API manda tem o seu, e nenhum se repete', () => {
		const tipos = Object.values(TipoLembrete)
		expect(tipos).toHaveLength(5)
		const icones = tipos.map(iconeDoAviso)
		for (const icone of icones) expect(icone).not.toBe(Bell)
		expect(new Set(icones).size).toBe(tipos.length)
	})

	it('o mapa, para o Gabriel conferir com o pen (`K24kbd`)', () => {
		expect(iconeDoAviso(TipoLembrete.CONFIRMACAO)).toBe(CalendarCheck)
		expect(iconeDoAviso(TipoLembrete.LEMBRETE_24H)).toBe(Calendar)
		expect(iconeDoAviso(TipoLembrete.LEMBRETE_2H)).toBe(Alarm)
		expect(iconeDoAviso(TipoLembrete.AVISO_ALTERACAO)).toBe(ClockClockwise)
		expect(iconeDoAviso(TipoLembrete.AVISO_CANCELAMENTO)).toBe(CalendarX)
	})

	it('o tipo que o app não conhece, ou o aviso sem tipo (o da bandeja sem dados), fica com o sino', () => {
		expect(iconeDoAviso('DOCUMENTO_DEVOLVIDO')).toBe(Bell)
		expect(iconeDoAviso('')).toBe(Bell)
		expect(iconeDoAviso(null)).toBe(Bell)
		// nada do protótipo do objeto passa por tipo
		expect(iconeDoAviso('toString')).toBe(Bell)
	})
})
