import { describe, expect, it } from 'bun:test'
import { contagemDoPrazo, passoDaFolha, passoDoAviso } from './folhaDoEnvio'

const AGORA = new Date('2026-12-22T17:00:00.000Z')
const daquiA = (ms: number) => new Date(AGORA.getTime() + ms).toISOString()
const primeiro = { envioId: 'e1', leadId: 'l1', expiraEm: daquiA(60_000) }
const segundo = { envioId: 'e2', leadId: 'l2', expiraEm: daquiA(200_000) }

describe('hub · a folha do lead novo no celular (task 130.7)', () => {
	describe('contagemDoPrazo', () => {
		it('é minuto e segundo, com o segundo em dois dígitos', () => {
			expect(contagemDoPrazo(daquiA(192_000), AGORA)).toBe('3:12')
			expect(contagemDoPrazo(daquiA(300_000), AGORA)).toBe('5:00')
			expect(contagemDoPrazo(daquiA(9_000), AGORA)).toBe('0:09')
		})

		it('só mostra zero quando o prazo passou', () => {
			expect(contagemDoPrazo(daquiA(1), AGORA)).toBe('0:01')
			expect(contagemDoPrazo(daquiA(0), AGORA)).toBe('0:00')
			expect(contagemDoPrazo(daquiA(-5_000), AGORA)).toBe('0:00')
		})
	})

	describe('passoDaFolha', () => {
		const base = {
			aberta: null,
			vivos: [primeiro, segundo],
			fechados: new Set<string>(),
			encerrados: new Set<string>(),
			celular: true,
			respondendo: false,
			outroDialogo: false,
			esperandoOAviso: false,
			agora: AGORA,
		}

		it('sem folha, abre o que expira primeiro, em qualquer ordem da leitura', () => {
			expect(passoDaFolha({ ...base, vivos: [segundo, primeiro] })).toEqual({
				passo: 'abrir',
				envio: primeiro,
			})
		})

		it('o fechado sem resposta não reabre sozinho; vem o seguinte', () => {
			expect(passoDaFolha({ ...base, fechados: new Set(['e1']) })).toEqual({ passo: 'abrir', envio: segundo })
			expect(passoDaFolha({ ...base, fechados: new Set(['e1', 'e2']) }).passo).toBe('nada')
		})

		it('o já respondido não abre, mesmo com a leitura ainda trazendo ele', () => {
			expect(passoDaFolha({ ...base, vivos: [primeiro], encerrados: new Set(['e1']) }).passo).toBe('nada')
		})

		it('não abre no desktop, sobre outro diálogo, nem enquanto confere o envio do aviso', () => {
			expect(passoDaFolha({ ...base, celular: false }).passo).toBe('nada')
			expect(passoDaFolha({ ...base, outroDialogo: true }).passo).toBe('nada')
			expect(passoDaFolha({ ...base, esperandoOAviso: true }).passo).toBe('nada')
		})

		it('aberta, fica no mesmo envio mesmo que chegue outro que expira antes', () => {
			expect(passoDaFolha({ ...base, aberta: segundo }).passo).toBe('nada')
		})

		it('o tempo acabou: fecha dizendo que expirou', () => {
			const vencido = { ...primeiro, expiraEm: daquiA(0) }
			expect(passoDaFolha({ ...base, aberta: vencido, vivos: [segundo] })).toEqual({
				passo: 'fechar',
				porque: 'expirou',
			})
		})

		it('saiu da leitura antes do prazo: fecha dizendo que saiu', () => {
			expect(passoDaFolha({ ...base, aberta: primeiro, vivos: [] })).toEqual({
				passo: 'fechar',
				porque: 'saiu',
			})
		})

		it('respondido aqui: fecha sem outro texto, porque a resposta já tem o seu', () => {
			const entrada = { ...base, aberta: primeiro, encerrados: new Set(['e1']) }
			expect(passoDaFolha(entrada)).toEqual({ passo: 'fechar', porque: 'respondido' })
		})

		it('com a resposta em voo, espera: nem o fim do prazo fecha', () => {
			const vencido = { ...primeiro, expiraEm: daquiA(-1) }
			expect(passoDaFolha({ ...base, aberta: vencido, vivos: [], respondendo: true }).passo).toBe('nada')
		})

		it('a janela que passou a ser larga fecha a folha, sem dizer nada', () => {
			expect(passoDaFolha({ ...base, aberta: primeiro, celular: false })).toEqual({
				passo: 'fechar',
				porque: 'desktop',
			})
		})
	})

	describe('passoDoAviso', () => {
		const base = { leadId: 'l2', vivos: [primeiro, segundo], conferido: false, ocupado: false }

		it('o lead do aviso abre, mesmo que outro expire antes', () => {
			expect(passoDoAviso(base)).toEqual({ passo: 'abrir', envio: segundo })
		})

		it('sem o envio na leitura, relê antes de dizer que não está mais com ele', () => {
			expect(passoDoAviso({ ...base, leadId: 'l9' }).passo).toBe('conferir')
			expect(passoDoAviso({ ...base, leadId: 'l9', conferido: true }).passo).toBe('acabou')
		})

		it('sem aviso na URL, ou com uma ação ou outro diálogo na frente, nada', () => {
			expect(passoDoAviso({ ...base, leadId: null }).passo).toBe('nada')
			expect(passoDoAviso({ ...base, ocupado: true }).passo).toBe('nada')
		})
	})
})
