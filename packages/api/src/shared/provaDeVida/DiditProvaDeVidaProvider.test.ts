import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import type { BaseError } from '@shared/types/BaseError'
import { assinarAviso } from './assinatura'
import { DiditProvaDeVidaProvider, MAIOR_IMAGEM_DA_DIDIT_BYTES } from './DiditProvaDeVidaProvider'
import { falhaDaDiditInteira } from './ProvaDeVidaErrors'

type Chamada = { url: string; init?: RequestInit }
const antes = { ...process.env }

describe('DiditProvaDeVidaProvider', () => {
	let didit: DiditProvaDeVidaProvider
	let chamadas: Chamada[]
	let respostas: (Response | (() => Promise<Response>))[]

	beforeEach(() => {
		process.env.DIDIT_API_KEY = 'chave'
		process.env.DIDIT_WORKFLOW_ID = '11111111-2222-3333-4444-555555555555'
		process.env.DIDIT_WEBHOOK_SECRET = 'segredo'
		didit = new DiditProvaDeVidaProvider()
		chamadas = []
		respostas = []
		didit.buscar = (async (url: string, init?: RequestInit) => {
			chamadas.push({ url, init })
			const r = respostas.shift()
			if (typeof r === 'function') return r()
			return r ?? new Response('{}', { status: 500 })
		}) as typeof fetch
	})

	afterEach(() => {
		process.env = { ...antes }
	})

	const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status })
	const decisao = (status: string, extra: Record<string, unknown> = {}) =>
		json({
			status,
			id_verifications: [
				{
					status: 'Approved',
					front_image: 'https://img/f?X-Amz-Signature=segredo',
					back_image: null,
					warnings: [],
				},
			],
			liveness_checks: [{ status: 'Approved', score: 89.92, warnings: [] }],
			face_matches: [{ status: 'Approved', score: 65.43, warnings: [] }],
			...extra,
		})
	const codigo = async (p: Promise<unknown>) => ((await p.catch(e => e)) as BaseError<string>).code

	it('só fica configurado com as três variáveis', () => {
		expect(didit.configurado).toBe(true)
		delete process.env.DIDIT_WEBHOOK_SECRET
		expect(new DiditProvaDeVidaProvider().configurado).toBe(false)
	})

	it('abre a sessão com o workflow, o id do cliente e o CPF esperado, nunca o CPF no vendor_data (R8)', async () => {
		respostas.push(
			json(
				{
					session_id: 's-1',
					session_token: 't',
					url: 'https://verify.didit.me/session/t',
					status: 'Not Started',
				},
				201,
			),
		)
		expect(await didit.abrirSessao({ clienteId: 'c-1', cpf: '52998224725' })).toEqual({
			sessaoId: 's-1',
			url: 'https://verify.didit.me/session/t',
		})
		const [c] = chamadas
		expect(c?.url).toBe('https://verification.didit.me/v3/session/')
		expect(c?.init?.method).toBe('POST')
		expect(new Headers(c?.init?.headers).get('x-api-key')).toBe('chave')
		expect(JSON.parse(String(c?.init?.body))).toEqual({
			workflow_id: '11111111-2222-3333-4444-555555555555',
			vendor_data: 'c-1',
			// o fluxo hospedado em português do Brasil (revisor da #300: `pt` é o português genérico)
			language: 'pt-BR',
			expected_details: { identification_number: '52998224725', id_country: 'BRA' },
		})
		// toda chamada tem prazo que corta o pedido de verdade (revisão do plano, J12)
		expect(c?.init?.signal).toBeInstanceOf(AbortSignal)
	})

	it('400 (sem crédito), 401, 403, 429, 5xx e a rede viram PROVA_DE_VIDA_INDISPONIVEL', async () => {
		for (const status of [400, 401, 403, 429, 503]) {
			respostas.push(json({ detail: 'x' }, status))
			expect(await codigo(didit.abrirSessao({ clienteId: 'c', cpf: '1' }))).toBe('PROVA_DE_VIDA_INDISPONIVEL')
		}
		respostas.push(() => Promise.reject(new TypeError('fetch failed')))
		expect(await codigo(didit.abrirSessao({ clienteId: 'c', cpf: '1' }))).toBe('PROVA_DE_VIDA_INDISPONIVEL')
		respostas.push(json({ session_id: 's' }, 201))
		expect(await codigo(didit.abrirSessao({ clienteId: 'c', cpf: '1' }))).toBe('PROVA_DE_VIDA_INDISPONIVEL')
	})

	it('o tempo esgotado também vira PROVA_DE_VIDA_INDISPONIVEL', async () => {
		respostas.push(() => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')))
		expect(await codigo(didit.decisao('s'))).toBe('PROVA_DE_VIDA_INDISPONIVEL')
	})

	it('traduz cada status da sessão', async () => {
		const casos: [string, unknown][] = [
			['Approved', { final: true, status: 'APROVADA', resultado: 'CONFIRMADO' }],
			['APPROVED', { final: true, status: 'APROVADA', resultado: 'CONFIRMADO' }],
			['Expired', { final: true, status: 'EXPIRADA', resultado: 'EXPIRADA' }],
			['Kyc Expired', { final: true, status: 'EXPIRADA', resultado: 'EXPIRADA' }],
			['Abandoned', { final: true, status: 'EXPIRADA', resultado: 'EXPIRADA' }],
			['In Progress', { final: false }],
			['Not Started', { final: false }],
			['Awaiting User', { final: false }],
			['Resubmitted', { final: false }],
			['Um status novo', { final: false }],
		]
		for (const [status, esperado] of casos) {
			respostas.push(decisao(status))
			expect({ status, d: await didit.decisao('s-1') }).toMatchObject({ status, d: esperado as object })
		}
		expect(chamadas[0]?.url).toBe('https://verification.didit.me/v3/session/s-1/decision/')
	})

	it('recusa: documento quando a etapa do documento recusou, rosto no resto; In Review conta como recusa', async () => {
		respostas.push(
			decisao('Declined', {
				id_verifications: [{ status: 'Declined', warnings: [{ risk: 'DOCUMENT_EXPIRED' }] }],
			}),
		)
		expect(await didit.decisao('s')).toMatchObject({
			status: 'RECUSADA',
			resultado: 'DOCUMENTO_NAO_CONFIRMADO',
		})
		respostas.push(
			decisao('Declined', {
				face_matches: [{ status: 'Declined', score: 12, warnings: [{ risk: 'LOW_FACE_MATCH_SIMILARITY' }] }],
			}),
		)
		const rosto = await didit.decisao('s')
		expect(rosto).toMatchObject({ status: 'RECUSADA', resultado: 'ROSTO_NAO_CONFIRMADO' })
		expect(rosto.final && rosto.etapas.rosto).toEqual({
			status: 'Declined',
			score: 12,
			riscos: ['LOW_FACE_MATCH_SIMILARITY'],
		})
		respostas.push(decisao('In Review'))
		expect(await didit.decisao('s')).toMatchObject({ status: 'RECUSADA', resultado: 'ROSTO_NAO_CONFIRMADO' })
	})

	it('os blocos da decisão podem vir nulos: as etapas ficam nulas, sem erro', async () => {
		respostas.push(
			json({ status: 'Expired', id_verifications: null, liveness_checks: null, face_matches: null }),
		)
		expect(await didit.decisao('s')).toEqual({
			final: true,
			status: 'EXPIRADA',
			resultado: 'EXPIRADA',
			etapas: { documento: null, vida: null, rosto: null },
		})
	})

	it('a decisão nunca leva imagem nem link: só status, score e riscos', async () => {
		respostas.push(decisao('Approved'))
		expect(JSON.stringify(await didit.decisao('s'))).not.toContain('img/f')
	})

	it('baixa a frente pelo link novo da decisão, sem a chave no pedido da imagem', async () => {
		respostas.push(decisao('Approved'), new Response(new Uint8Array([0xff, 0xd8, 0xff, 1])))
		const imagens = await didit.baixarDocumento('s-1')
		expect(imagens.frente).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 1]))
		expect(imagens.verso).toBeNull()
		expect(chamadas[1]?.url).toBe('https://img/f?X-Amz-Signature=segredo')
		expect(new Headers(chamadas[1]?.init?.headers).get('x-api-key')).toBeNull()
		expect(chamadas[1]?.init?.signal).toBeInstanceOf(AbortSignal)
	})

	it('frente e verso', async () => {
		respostas.push(
			decisao('Approved', {
				id_verifications: [{ status: 'Approved', front_image: 'https://img/f', back_image: 'https://img/v' }],
			}),
			new Response(new Uint8Array([1])),
			new Response(new Uint8Array([2])),
		)
		expect(await didit.baixarDocumento('s')).toEqual({
			frente: new Uint8Array([1]),
			verso: new Uint8Array([2]),
		})
	})

	it('sem front_image (o workflow que não libera o campo, revisão J8): DOCUMENTO_SEM_IMAGEM (P8)', async () => {
		respostas.push(
			decisao('Approved', { id_verifications: [{ status: 'Approved', front_image: null, warnings: [] }] }),
		)
		expect(await codigo(didit.baixarDocumento('s'))).toBe('DOCUMENTO_SEM_IMAGEM')
	})

	it('a imagem que não baixa: PROVA_DE_VIDA_INDISPONIVEL (Review Focus 2)', async () => {
		respostas.push(decisao('Approved'), new Response('x', { status: 403 }))
		expect(await codigo(didit.baixarDocumento('s'))).toBe('PROVA_DE_VIDA_INDISPONIVEL')
	})

	/**
	 * Revisão do plano, J12: a leitura para no teto. E o teste da #300: a imagem acima dele é do próprio arquivo, dá o
	 * mesmo erro a cada tentativa, e não pode passar por falha passageira (J6 estreitado): `IMAGEM_ACIMA_DO_TETO`.
	 */
	it('a imagem grande demais é cortada no teto, sem ler o resto, e é recusa do arquivo', async () => {
		const grande = new Uint8Array(MAIOR_IMAGEM_DA_DIDIT_BYTES + 10)
		respostas.push(decisao('Approved'), new Response(grande))
		expect(await codigo(didit.baixarDocumento('s'))).toBe('IMAGEM_ACIMA_DO_TETO')
		respostas.push(
			decisao('Approved'),
			new Response(new Uint8Array(1), {
				headers: { 'content-length': String(MAIOR_IMAGEM_DA_DIDIT_BYTES + 1) },
			}),
		)
		expect(await codigo(didit.baixarDocumento('s'))).toBe('IMAGEM_ACIMA_DO_TETO')
	})

	it('o erro de rede da imagem não leva o link pré-assinado para o log (revisão do plano, J13)', async () => {
		respostas.push(decisao('Approved'), () =>
			Promise.reject(new TypeError('fetch failed: https://img/f?X-Amz-Signature=segredo')),
		)
		const erro = await didit.baixarDocumento('s').catch(e => e)
		expect((erro as BaseError<string>).code).toBe('PROVA_DE_VIDA_INDISPONIVEL')
		expect(JSON.stringify((erro as BaseError<string>).details)).not.toContain('segredo')
		expect(erroParaOLog(erro)).not.toContain('segredo')
	})

	it('apagar: 200 e 404 (já apagada) passam; 503 lança', async () => {
		respostas.push(json({}), json({}, 404), json({}, 503))
		await didit.apagarSessao('s')
		await didit.apagarSessao('s')
		expect(await codigo(didit.apagarSessao('s'))).toBe('PROVA_DE_VIDA_INDISPONIVEL')
		expect(chamadas[0]?.url).toBe('https://verification.didit.me/v3/session/s/delete/')
		expect(chamadas[0]?.init?.method).toBe('DELETE')
		// o template do rosto sai junto, seja qual for a política do console (o que os termos prometem)
		expect(JSON.parse(String(chamadas[0]?.init?.body))).toEqual({ retain_face_embeddings: false })
	})

	/**
	 * Revisor da #300: apagar a sessão não apaga o User do `vendor_data`, que guarda o nome e a data de nascimento lidos
	 * do documento. `POST /v3/users/delete/` (docs.didit.me, management-api/users/delete): qualquer chave ativa da
	 * aplicação; o que não casa é pulado (`deleted: 0`), sem 404.
	 */
	it('apagar o User do cliente: o vendor_data na lista; 200 passa, mesmo sem nada apagado; 503 lança', async () => {
		respostas.push(json({ deleted: 1 }), json({ deleted: 0 }), json({}, 503))
		await didit.apagarUsuario('c-1')
		await didit.apagarUsuario('c-1')
		expect(await codigo(didit.apagarUsuario('c-1'))).toBe('PROVA_DE_VIDA_INDISPONIVEL')
		expect(chamadas[0]?.url).toBe('https://verification.didit.me/v3/users/delete/')
		expect(chamadas[0]?.init?.method).toBe('POST')
		expect(new Headers(chamadas[0]?.init?.headers).get('x-api-key')).toBe('chave')
		expect(JSON.parse(String(chamadas[0]?.init?.body))).toEqual({ vendor_data_list: ['c-1'] })
	})

	/** Revisor da #300 (J12): cada pedido leva o prazo que corta de verdade, não só o primeiro. */
	it('toda chamada leva o AbortSignal: sessão, decisão, imagem, exclusão e User', async () => {
		respostas.push(
			json({ session_id: 's', url: 'https://verify.didit.me/session/t' }, 201),
			decisao('Approved'),
			decisao('Approved'),
			new Response(new Uint8Array([1, 2, 3])),
			json({}),
			json({ deleted: 1 }),
		)
		await didit.abrirSessao({ clienteId: 'c', cpf: '1' })
		await didit.decisao('s')
		await didit.baixarDocumento('s')
		await didit.apagarSessao('s')
		await didit.apagarUsuario('c')
		expect(chamadas).toHaveLength(6)
		for (const c of chamadas) expect(c.init?.signal).toBeInstanceOf(AbortSignal)
	})

	/**
	 * Revisor da #300: o 404 é da sessão (aberta com outra chave, apagada no console), não da Didit inteira. A rotina
	 * para só no que é da Didit inteira: sem status (rede, tempo), 401, 403, 429 e 5xx.
	 */
	it('a falha da Didit inteira e a de uma sessão só', async () => {
		const falha = async (r: Response | (() => Promise<Response>)) => {
			respostas.push(r)
			return didit.decisao('s').catch(e => e)
		}
		expect(falhaDaDiditInteira(await falha(json({}, 404)))).toBe(false)
		expect(falhaDaDiditInteira(await falha(json({}, 400)))).toBe(false)
		for (const status of [401, 403, 429, 500, 503])
			expect(falhaDaDiditInteira(await falha(json({}, status)))).toBe(true)
		expect(falhaDaDiditInteira(await falha(() => Promise.reject(new TypeError('fetch failed'))))).toBe(true)
		expect(falhaDaDiditInteira(new Error('outra coisa'))).toBe(false)
	})

	it('confere o aviso com o DIDIT_WEBHOOK_SECRET (o HMAC de um corpo e de um segredo fixos)', () => {
		// o hex do HMAC-SHA256 dos bytes crus (docs.didit.me/integration/webhooks), calculado fora do código
		expect(assinarAviso(JSON.stringify({ session_id: 's', event_id: 'e' }), 'segredo')).toBe(
			'113257f00de598fa79f6cc8653003284ab7781121c0e042ed233c537d8ff0320',
		)
		const agora = new Date()
		const horario = String(Math.floor(agora.getTime() / 1000))
		const corpo = JSON.stringify({ session_id: 's', event_id: 'e', timestamp: Number(horario) })
		expect(
			didit.conferirAviso(corpo, { assinatura: assinarAviso(corpo, 'segredo'), horario }, agora),
		).toEqual({
			tipo: 'SESSAO',
			sessaoId: 's',
			eventoId: 'e',
		})
		expect(
			didit.conferirAviso(corpo, { assinatura: assinarAviso(corpo, 'outro'), horario }, agora),
		).toBeNull()
	})

	/**
	 * Review do Codex na #300: o `X-Timestamp` não é assinado. Sem conferir o `timestamp` do corpo (assinado, e renovado a
	 * cada nova tentativa da Didit), dois avisos capturados voltariam para sempre com um cabeçalho de agora.
	 */
	it('o aviso velho com um X-Timestamp novo é recusado: vale o horário assinado no corpo', () => {
		const agora = new Date()
		const horario = String(Math.floor(agora.getTime() / 1000))
		const assinado = (corpo: object) => {
			const cru = JSON.stringify(corpo)
			return didit.conferirAviso(cru, { assinatura: assinarAviso(cru, 'segredo'), horario }, agora)
		}
		const umaHoraAtras = Number(horario) - 3600
		expect(assinado({ session_id: 's', event_id: 'e', timestamp: umaHoraAtras })).toBeNull()
		expect(assinado({ session_id: 's', event_id: 'e' })).toBeNull()
		expect(assinado({ session_id: 's', event_id: 'e', timestamp: Number(horario) - 120 })).toEqual({
			tipo: 'SESSAO',
			sessaoId: 's',
			eventoId: 'e',
		})
	})
})
