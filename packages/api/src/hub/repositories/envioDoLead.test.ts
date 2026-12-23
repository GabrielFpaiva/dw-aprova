import { describe, expect, it } from 'bun:test'
import { anuncioDoEnvio } from './envioDoLead'

describe('hub · o anúncio na leitura do envio (task 130.7)', () => {
	it('é o título que veio na conversa, quando há', () => {
		expect(anuncioDoEnvio('Use seu FGTS', '1202 · Outro')).toBe('Use seu FGTS')
	})

	it('sem o título, é o do lead sem o número do anúncio', () => {
		expect(anuncioDoEnvio(null, '1202 · Saia do aluguel')).toBe('Saia do aluguel')
		expect(anuncioDoEnvio('  ', 'video-fgts')).toBe('video-fgts')
		// o número faz parte do título quando não é o id que a Duda põe na frente
		expect(anuncioDoEnvio(null, '2 quartos com varanda')).toBe('2 quartos com varanda')
	})

	it('só o número não diz nada a quem lê: nulo', () => {
		expect(anuncioDoEnvio(null, '120210000')).toBeNull()
		expect(anuncioDoEnvio(null, '')).toBeNull()
		expect(anuncioDoEnvio(null, null)).toBeNull()
	})
})
