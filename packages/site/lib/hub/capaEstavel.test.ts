import { describe, expect, it } from 'bun:test'
import { capaQueFica, capasQueFicam, VALIDADE_DA_CAPA_MS } from './capaEstavel'

/**
 * Anexo B, item 63: a API assina a capa de novo a cada leitura (URL nova, válida por 1 h). A cada
 * releitura da B10 (a troca de aba, a escrita), a imagem baixava de novo e piscava. A tela guarda a
 * primeira URL do empreendimento enquanto ela vale.
 */
describe('hub · a capa que fica na tela', () => {
	it('a mesma capa assinada de novo mantém a URL que já está na tela', () => {
		const antes = capaQueFica(null, { empreendimentoId: 'e1', url: 'https://x/capa?token=1' }, 0)
		const depois = capaQueFica(antes, { empreendimentoId: 'e1', url: 'https://x/capa?token=2' }, 60_000)
		expect(depois.url).toBe('https://x/capa?token=1')
	})

	it('outro empreendimento troca a capa', () => {
		const antes = capaQueFica(null, { empreendimentoId: 'e1', url: 'https://x/a?token=1' }, 0)
		const depois = capaQueFica(antes, { empreendimentoId: 'e2', url: 'https://x/b?token=1' }, 1_000)
		expect(depois.url).toBe('https://x/b?token=1')
	})

	it('perto de vencer a assinatura, passa a nova', () => {
		const antes = capaQueFica(null, { empreendimentoId: 'e1', url: 'https://x/capa?token=1' }, 0)
		const depois = capaQueFica(
			antes,
			{ empreendimentoId: 'e1', url: 'https://x/capa?token=2' },
			VALIDADE_DA_CAPA_MS + 1,
		)
		expect(depois.url).toBe('https://x/capa?token=2')
	})

	it('o empreendimento que perdeu a capa fica sem', () => {
		const antes = capaQueFica(null, { empreendimentoId: 'e1', url: 'https://x/capa?token=1' }, 0)
		expect(capaQueFica(antes, { empreendimentoId: 'e1', url: null }, 1_000).url).toBeNull()
	})
})

/**
 * Anexo B, P2 da frente A8: as miniaturas da A09 piscavam pelo mesmo motivo, uma por empreendimento
 * da lista. Cada uma fica com a URL que já está na tela.
 */
describe('hub · as capas da lista que ficam na tela', () => {
	it('cada empreendimento mantém a sua capa reassinada, e o novo entra com a dele', () => {
		const antes = capasQueFicam(
			new Map(),
			[
				{ empreendimentoId: 'e1', url: 'https://x/a?token=1' },
				{ empreendimentoId: 'e2', url: null },
			],
			0,
		)
		const depois = capasQueFicam(
			antes,
			[
				{ empreendimentoId: 'e1', url: 'https://x/a?token=2' },
				{ empreendimentoId: 'e2', url: null },
				{ empreendimentoId: 'e3', url: 'https://x/c?token=2' },
			],
			60_000,
		)
		expect(depois.get('e1')?.url).toBe('https://x/a?token=1')
		expect(depois.get('e2')?.url).toBeNull()
		expect(depois.get('e3')?.url).toBe('https://x/c?token=2')
	})

	it('o empreendimento que saiu da lista sai do mapa', () => {
		const antes = capasQueFicam(new Map(), [{ empreendimentoId: 'e1', url: 'https://x/a?token=1' }], 0)
		expect(capasQueFicam(antes, [], 1_000).has('e1')).toBe(false)
	})
})
