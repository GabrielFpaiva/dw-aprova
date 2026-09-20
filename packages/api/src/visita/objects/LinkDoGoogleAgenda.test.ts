import { describe, expect, it } from 'bun:test'
import { linkDaAgendaDaVisita, linkDoGoogleAgenda, TITULO_DO_EVENTO } from './LinkDoGoogleAgenda'

const evento = {
	titulo: TITULO_DO_EVENTO,
	inicioEm: new Date('2026-10-04T14:00:00.000Z'),
	fimEm: new Date('2026-10-04T15:00:00.000Z'),
	local: 'Estande de vendas, Av. Epitácio Pessoa 1200',
	descricao: 'Levar documento com foto',
}

describe('linkDoGoogleAgenda', () => {
	it('carimba as duas pontas em UTC compacto', () => {
		const url = new URL(linkDoGoogleAgenda(evento))

		expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
		expect(url.searchParams.get('action')).toBe('TEMPLATE')
		expect(url.searchParams.get('dates')).toBe('20261004T140000Z/20261004T150000Z')
	})

	it('escapa título, local e descrição em vez de concatenar', () => {
		const url = new URL(
			linkDoGoogleAgenda({ ...evento, titulo: 'Visita & cia', local: 'Rua A, 10 — sala 2' }),
		)

		expect(url.searchParams.get('text')).toBe('Visita & cia')
		expect(url.searchParams.get('location')).toBe('Rua A, 10 — sala 2')
		expect(url.searchParams.get('details')).toBe('Levar documento com foto')
	})

	it('atravessa a meia-noite sem perder o dia', () => {
		const url = new URL(
			linkDoGoogleAgenda({
				...evento,
				inicioEm: new Date('2026-10-04T23:30:00.000Z'),
				fimEm: new Date('2026-10-05T00:30:00.000Z'),
			}),
		)

		expect(url.searchParams.get('dates')).toBe('20261004T233000Z/20261005T003000Z')
	})

	it('sem descrição, não manda o parâmetro vazio', () => {
		const url = new URL(linkDoGoogleAgenda({ ...evento, descricao: null }))

		expect(url.searchParams.has('details')).toBe(false)
	})
})

describe('linkDaAgendaDaVisita', () => {
	it('extrai início, fim, local e observação da visita, com o título fixo', () => {
		const visita = {
			inicioEm: new Date('2026-10-04T14:00:00.000Z'),
			fimEm: new Date('2026-10-04T15:00:00.000Z'),
			local: 'Estande de vendas, Av. Epitácio Pessoa 1200',
			observacao: 'Levar documento com foto',
		}

		const url = new URL(linkDaAgendaDaVisita(visita))

		expect(url.searchParams.get('text')).toBe(TITULO_DO_EVENTO)
		expect(url.searchParams.get('dates')).toBe('20261004T140000Z/20261004T150000Z')
		expect(url.searchParams.get('location')).toBe(visita.local)
		expect(url.searchParams.get('details')).toBe(visita.observacao)
	})

	it('sem observação, não manda details', () => {
		const url = new URL(
			linkDaAgendaDaVisita({
				inicioEm: new Date('2026-10-04T14:00:00.000Z'),
				fimEm: new Date('2026-10-04T15:00:00.000Z'),
				local: 'Estande de vendas',
				observacao: null,
			}),
		)

		expect(url.searchParams.has('details')).toBe(false)
	})
})
