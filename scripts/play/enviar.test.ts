import { describe, expect, it } from 'bun:test'
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { assercaoJwt, type ContaDeServico, enviar, exigirMain, lerArgumentos } from './enviar'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const CONTA: ContaDeServico = {
	client_email: 'play@projeto.iam.gserviceaccount.com',
	private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
	token_uri: 'https://oauth2.googleapis.com/token',
}

describe('lerArgumentos', () => {
	it('liga o nome ao pacote e ao AAB do app, com teste interno por padrão', () => {
		const hub = lerArgumentos(['hub'])
		expect(hub.pacote).toBe('br.com.dwimoveisjp.hub')
		expect(hub.aab).toEndWith('packages/hub/android/app/build/outputs/bundle/release/app-release.aab')
		expect(hub.faixa).toBe('internal')
		expect(lerArgumentos(['app', 'alpha'])).toMatchObject({
			pacote: 'br.com.dwimoveisjp.app',
			faixa: 'alpha',
		})
	})

	it('recusa produção e app desconhecido', () => {
		expect(() => lerArgumentos(['hub', 'production'])).toThrow(/produção/)
		expect(() => lerArgumentos(['site'])).toThrow(/app ou hub/)
		expect(() => lerArgumentos([])).toThrow(/app ou hub/)
	})
})

describe('exigirMain', () => {
	it('só envia da main', () => {
		expect(() => exigirMain('main')).not.toThrow()
		expect(() => exigirMain('feat/hub-android')).toThrow(/feat\/hub-android.*main/)
	})
})

describe('assercaoJwt', () => {
	it('assina com a chave da conta e pede só o escopo da publicação', () => {
		const jwt = assercaoJwt(CONTA, 1_000)
		const [cabecalho = '', corpo = '', assinatura = ''] = jwt.split('.')
		expect(JSON.parse(Buffer.from(cabecalho, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' })
		expect(JSON.parse(Buffer.from(corpo, 'base64url').toString())).toEqual({
			iss: CONTA.client_email,
			scope: 'https://www.googleapis.com/auth/androidpublisher',
			aud: CONTA.token_uri,
			iat: 1_000,
			exp: 4_600,
		})
		const chave = createPublicKey(publicKey.export({ type: 'spki', format: 'pem' }))
		expect(
			verify('RSA-SHA256', Buffer.from(`${cabecalho}.${corpo}`), chave, Buffer.from(assinatura, 'base64url')),
		).toBe(true)
	})
})

describe('enviar', () => {
	type Chamada = { metodo: string; url: string; corpo?: unknown }

	function apiFalsa(falharEm?: string) {
		const chamadas: Chamada[] = []
		const buscar = async (url: string, init: RequestInit = {}) => {
			const metodo = init.method ?? 'GET'
			const json = typeof init.body === 'string' && init.body.startsWith('{')
			const corpo = json ? JSON.parse(init.body as string) : init.body
			chamadas.push({ metodo, url, corpo })
			if (falharEm && url.includes(falharEm))
				return new Response('{"error":{"message":"recusado"}}', { status: 403 })
			if (url === CONTA.token_uri) return Response.json({ access_token: 'tok' })
			if (url.endsWith('/edits') && metodo === 'POST') return Response.json({ id: 'ed1' })
			if (url.includes('/bundles')) return Response.json({ versionCode: 7 })
			return Response.json({})
		}
		return { chamadas, buscar: buscar as typeof fetch }
	}

	it('abre a edição, sobe o AAB, põe a versão na faixa e confirma', async () => {
		const { chamadas, buscar } = apiFalsa()
		const aab = new Uint8Array([1, 2, 3])
		const versao = await enviar({
			conta: CONTA,
			pacote: 'br.com.dwimoveisjp.hub',
			faixa: 'internal',
			aab,
			buscar,
			agora: () => 1,
		})
		expect(versao).toBe(7)
		const base = 'https://androidpublisher.googleapis.com'
		const app = 'applications/br.com.dwimoveisjp.hub'
		expect(chamadas.map(c => `${c.metodo} ${c.url}`)).toEqual([
			`POST ${CONTA.token_uri}`,
			`POST ${base}/androidpublisher/v3/${app}/edits`,
			`POST ${base}/upload/androidpublisher/v3/${app}/edits/ed1/bundles?uploadType=media`,
			`PUT ${base}/androidpublisher/v3/${app}/edits/ed1/tracks/internal`,
			`POST ${base}/androidpublisher/v3/${app}/edits/ed1:commit`,
		])
		expect(chamadas[2]?.corpo).toBe(aab)
		expect(chamadas[3]?.corpo).toEqual({
			track: 'internal',
			releases: [{ versionCodes: ['7'], status: 'completed' }],
		})
	})

	it('falha com a mensagem da Play e apaga a edição aberta', async () => {
		const { chamadas, buscar } = apiFalsa('/bundles')
		const envio = enviar({
			conta: CONTA,
			pacote: 'p',
			faixa: 'internal',
			aab: new Uint8Array(),
			buscar,
			agora: () => 1,
		})
		await expect(envio).rejects.toThrow(/403.*recusado/)
		expect(chamadas.at(-1)).toMatchObject({ metodo: 'DELETE' })
		expect(chamadas.at(-1)?.url).toEndWith('/edits/ed1')
	})
})
