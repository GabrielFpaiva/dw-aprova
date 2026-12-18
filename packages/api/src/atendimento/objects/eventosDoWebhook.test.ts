import { describe, expect, it } from 'bun:test'
import { eventosDoWebhook } from './eventosDoWebhook'

// O exemplo da nota "Duda Meta" (webhook do Instagram), corrigido para JSON válido.
const DW = '17841400000000000'
const PESSOA = '1784140000000001'
const mensagem = (message: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
	sender: { id: PESSOA },
	recipient: { id: DW },
	timestamp: 1700000000000,
	message,
	...extra,
})
const payload = (...messaging: unknown[]) => ({
	object: 'instagram',
	entry: [{ id: DW, time: 1700000000, messaging }],
})

describe('eventosDoWebhook', () => {
	it('lê a mensagem de texto, com a hora em milissegundos', () => {
		expect(eventosDoWebhook(payload(mensagem({ mid: 'mid.1', text: 'oi' })))).toEqual([
			{ contato: PESSOA, mid: 'mid.1', texto: 'oi', em: new Date(1700000000000), eco: false, anuncio: null },
		])
	})

	it('no eco, o contato é quem recebeu', () => {
		const [evento] = eventosDoWebhook(
			payload({
				sender: { id: DW },
				recipient: { id: PESSOA },
				timestamp: 1700000000000,
				message: { mid: 'mid.2', text: 'Olá!', is_echo: true },
			}),
		)
		expect(evento).toMatchObject({ contato: PESSOA, eco: true, texto: 'Olá!' })
	})

	it('foto vira texto, sem a URL', () => {
		const [evento] = eventosDoWebhook(
			payload(
				mensagem({
					mid: 'mid.3',
					attachments: [{ type: 'image', payload: { url: 'https://cdn/doc-rg.jpg' } }],
				}),
			),
		)
		expect(evento?.texto).toBe('[foto]')
		expect(JSON.stringify(evento)).not.toContain('cdn')
	})

	it('texto e anexos juntos', () => {
		const [evento] = eventosDoWebhook(
			payload(
				mensagem({
					mid: 'mid.4',
					text: 'olha',
					attachments: [{ type: 'audio' }, { type: 'video' }, { type: 'file' }],
				}),
			),
		)
		expect(evento?.texto).toBe('olha [áudio] [vídeo] [arquivo]')
	})

	it('o post ou reel compartilhado (o anúncio, no Direct) vira [publicação] com a legenda, sem a URL', () => {
		const [reel, post, semLegenda, estranho] = eventosDoWebhook(
			payload(
				mensagem({
					mid: 'mid.5',
					attachments: [
						{
							type: 'ig_reel',
							payload: {
								url: 'https://cdn/reel.mp4',
								title: '  Porto Resort: visita guiada  ',
								reel_video_id: '9',
							},
						},
					],
				}),
				mensagem({ mid: 'mid.6', attachments: [{ type: 'share', payload: { url: 'https://cdn/x' } }] }),
				mensagem({ mid: 'mid.7', attachments: [{ type: 'template', payload: { title: 'x'.repeat(400) } }] }),
				mensagem({ mid: 'mid.8', attachments: [{ type: 'ig_post', payload: { title: 42 } }] }),
			),
		)
		expect(reel?.texto).toBe('[publicação: "Porto Resort: visita guiada"]')
		expect(post?.texto).toBe('[publicação]')
		expect(semLegenda?.texto.length).toBeLessThan(260)
		expect(estranho?.texto).toBe('[publicação]')
		expect(JSON.stringify([reel, post])).not.toContain('cdn')
	})

	it('o anúncio vem do referral dentro da mensagem', () => {
		const [evento] = eventosDoWebhook(
			payload(
				mensagem({
					mid: 'mid.5',
					text: 'quero saber',
					referral: {
						ref: 'x',
						ad_id: '120210',
						source: 'ADS',
						type: 'OPEN_THREAD',
						ads_context_data: { ad_title: 'Mangabeira 2 quartos', photo_url: 'https://cdn/foto.jpg' },
					},
				}),
			),
		)
		expect(evento?.anuncio).toEqual({ id: '120210', titulo: 'Mangabeira 2 quartos' })
	})

	it('o referral do link ig.me não é anúncio', () => {
		const [evento] = eventosDoWebhook(
			payload(
				mensagem(
					{ mid: 'mid.6', text: 'oi' },
					{ referral: { ref: 'site', source: 'IGME', type: 'OPEN_THREAD' } },
				),
			),
		)
		expect(evento?.anuncio).toBeNull()
	})

	it('lê cada evento sozinho e pula o que não é mensagem', () => {
		const corpo = {
			object: 'instagram',
			entry: [
				{
					id: DW,
					time: 1,
					messaging: [mensagem({ mid: 'mid.7', text: 'a' }), { sender: { id: PESSOA }, read: { mid: 'x' } }],
				},
				{
					id: DW,
					time: 1,
					messaging: [mensagem({ mid: 'mid.8', text: 'b' }), mensagem({ mid: 'mid.9' }), 'lixo'],
				},
				{ id: DW, time: 1 },
			],
		}
		expect(eventosDoWebhook(corpo).map(e => e.mid)).toEqual(['mid.7', 'mid.8'])
	})

	it('outro objeto não é do Instagram', () => {
		expect(eventosDoWebhook({ object: 'page', entry: [] })).toEqual([])
		expect(eventosDoWebhook(null)).toEqual([])
		expect(eventosDoWebhook('x')).toEqual([])
	})
})
