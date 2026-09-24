import { describe, expect, it } from 'bun:test'
import { decidirEmail } from './preferencia'

describe('decidirEmail', () => {
	it('sem preferência salva, o e-mail sai na hora', () => {
		expect(decidirEmail('INTERESSE_NOVO')).toBe('PENDENTE')
	})

	it('o tipo desligado não manda e-mail, nem no resumo', () => {
		const preferencia = { tiposSemEmail: ['INTERESSE_NOVO'] as const, frequencia: 'RESUMO_DIARIO' as const }
		expect(decidirEmail('INTERESSE_NOVO', preferencia)).toBe('DESLIGADO')
	})

	it('com resumo diário, o tipo ligado espera o resumo', () => {
		const preferencia = { tiposSemEmail: ['INTERESSE_NOVO'] as const, frequencia: 'RESUMO_DIARIO' as const }
		expect(decidirEmail('RETORNO_DA_CAIXA', preferencia)).toBe('AGUARDANDO_RESUMO')
	})

	it('o aviso da LGPD sai na hora, ignorando a preferência', () => {
		const preferencia = { tiposSemEmail: ['AVISO_LGPD'] as const, frequencia: 'RESUMO_DIARIO' as const }
		expect(decidirEmail('AVISO_LGPD', preferencia)).toBe('PENDENTE')
	})
})
