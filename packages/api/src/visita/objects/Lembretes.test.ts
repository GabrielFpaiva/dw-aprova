import { describe, expect, it } from 'bun:test'
import { TipoLembrete } from '@visita/enums'
import { lembretesDevidos, lembretesDoCancelamento } from './Lembretes'

const AGORA = new Date('2026-10-01T12:00:00.000Z')
const emHoras = (h: number) => new Date(AGORA.getTime() + h * 60 * 60 * 1000)

describe('lembretesDevidos', () => {
	it('visita distante gera a confirmação e os dois lembretes', () => {
		const devidos = lembretesDevidos(TipoLembrete.CONFIRMACAO, emHoras(72), AGORA)

		expect(devidos.map(l => l.tipo)).toEqual([
			TipoLembrete.CONFIRMACAO,
			TipoLembrete.LEMBRETE_24H,
			TipoLembrete.LEMBRETE_2H,
		])
		expect(devidos[0]?.enviarEm).toEqual(AGORA)
		expect(devidos[1]?.enviarEm).toEqual(emHoras(48))
		expect(devidos[2]?.enviarEm).toEqual(emHoras(70))
	})

	it('visita em menos de 24 horas não gera o de 24 horas', () => {
		const devidos = lembretesDevidos(TipoLembrete.CONFIRMACAO, emHoras(10), AGORA)

		expect(devidos.map(l => l.tipo)).toEqual([TipoLembrete.CONFIRMACAO, TipoLembrete.LEMBRETE_2H])
	})

	/**
	 * Lembrete com `enviarEm` vencido empurraria para o consumidor a decisão de ignorar o
	 * atrasado — e o primeiro cron a rodar mandaria "sua visita é amanhã" sobre uma visita
	 * que já aconteceu.
	 */
	it('visita em menos de 2 horas gera só o gatilho', () => {
		const devidos = lembretesDevidos(TipoLembrete.CONFIRMACAO, emHoras(1), AGORA)

		expect(devidos.map(l => l.tipo)).toEqual([TipoLembrete.CONFIRMACAO])
	})

	it('a remarcação avisa da alteração e recria as antecedências', () => {
		const devidos = lembretesDevidos(TipoLembrete.AVISO_ALTERACAO, emHoras(72), AGORA)

		expect(devidos.map(l => l.tipo)).toEqual([
			TipoLembrete.AVISO_ALTERACAO,
			TipoLembrete.LEMBRETE_24H,
			TipoLembrete.LEMBRETE_2H,
		])
	})

	it('o cancelamento avisa agora e não agenda antecedência nenhuma', () => {
		const devidos = lembretesDoCancelamento(AGORA)

		expect(devidos).toEqual([{ tipo: TipoLembrete.AVISO_CANCELAMENTO, enviarEm: AGORA }])
	})
})
