/**
 * Sobe o AAB já gerado de um app para uma faixa de teste da Google Play, pela API de publicação (androidpublisher v3).
 *
 *   bun run play:enviar hub            # teste interno
 *   bun run play:enviar app alpha      # teste fechado
 *
 * A conta de serviço (JSON) fica fora do repo: `PLAY_SERVICE_ACCOUNT` ou `~/.android-keys/play-service-account.json`.
 * Produção fica de fora de propósito: promover é decisão do Gabriel, no Play Console. O build é antes, pelo README de
 * cada app; o `versionCode` tem de ser maior que o último enviado, ou a Play recusa.
 */
import { createSign } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export interface ContaDeServico {
	client_email: string
	private_key: string
	token_uri: string
}

const APPS = {
	app: { pacote: 'br.com.dwimoveisjp.app', pasta: 'packages/app' },
	hub: { pacote: 'br.com.dwimoveisjp.hub', pasta: 'packages/hub' },
} as const
const FAIXAS_DE_TESTE = ['internal', 'alpha', 'beta'] as const
const API = 'https://androidpublisher.googleapis.com'

export function lerArgumentos(args: string[]) {
	const [nome, faixa = 'internal'] = args
	if (nome !== 'app' && nome !== 'hub') throw new Error('Diga qual app: app ou hub.')
	if (!(FAIXAS_DE_TESTE as readonly string[]).includes(faixa)) {
		throw new Error(
			`Faixa "${faixa}" recusada: só ${FAIXAS_DE_TESTE.join(', ')}. A produção se promove no Play Console.`,
		)
	}
	const { pacote, pasta } = APPS[nome]
	const aab = join(
		import.meta.dir,
		'..',
		'..',
		pasta,
		'android/app/build/outputs/bundle/release/app-release.aab',
	)
	return { pacote, aab, faixa }
}

// o AAB vai para quem testa: só o da main, depois de revisar e mesclar a PR
export function exigirMain(ramo: string) {
	if (ramo !== 'main') {
		throw new Error(
			`Você está em "${ramo}". Gere o AAB na main atualizada (PR mesclada e pull) e envie de lá.`,
		)
	}
}

export function assercaoJwt(conta: ContaDeServico, agoraEmSegundos: number): string {
	const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
	const cabecalhoECorpo = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
		iss: conta.client_email,
		scope: 'https://www.googleapis.com/auth/androidpublisher',
		aud: conta.token_uri,
		iat: agoraEmSegundos,
		exp: agoraEmSegundos + 3600,
	})}`
	const assinatura = createSign('RSA-SHA256')
		.update(cabecalhoECorpo)
		.sign(conta.private_key)
		.toString('base64url')
	return `${cabecalhoECorpo}.${assinatura}`
}

async function json<T>(resposta: Response): Promise<T> {
	if (!resposta.ok) throw new Error(`Play respondeu ${resposta.status}: ${await resposta.text()}`)
	return (await resposta.json()) as T
}

export async function enviar(o: {
	conta: ContaDeServico
	pacote: string
	faixa: string
	aab: Uint8Array
	buscar?: typeof fetch
	agora?: () => number
}): Promise<number> {
	const buscar = o.buscar ?? fetch
	const { access_token } = await json<{ access_token: string }>(
		await buscar(o.conta.token_uri, {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({
				grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
				assertion: assercaoJwt(o.conta, Math.floor((o.agora ?? Date.now)() / 1000)),
			}).toString(),
		}),
	)
	const auth = { authorization: `Bearer ${access_token}` }
	const app = `applications/${o.pacote}`
	const { id } = await json<{ id: string }>(
		await buscar(`${API}/androidpublisher/v3/${app}/edits`, { method: 'POST', headers: auth }),
	)
	const edicao = `${API}/androidpublisher/v3/${app}/edits/${id}`
	try {
		const { versionCode } = await json<{ versionCode: number }>(
			await buscar(`${API}/upload/androidpublisher/v3/${app}/edits/${id}/bundles?uploadType=media`, {
				method: 'POST',
				headers: { ...auth, 'content-type': 'application/octet-stream' },
				body: o.aab as BodyInit,
			}),
		)
		await json(
			await buscar(`${edicao}/tracks/${o.faixa}`, {
				method: 'PUT',
				headers: { ...auth, 'content-type': 'application/json' },
				body: JSON.stringify({
					track: o.faixa,
					releases: [{ versionCodes: [String(versionCode)], status: 'completed' }],
				}),
			}),
		)
		await json(await buscar(`${edicao}:commit`, { method: 'POST', headers: auth }))
		return versionCode
	} catch (erro) {
		// a edição aberta não vale nada sem o commit; apagar evita deixá-la presa até expirar
		await buscar(edicao, { method: 'DELETE', headers: auth }).catch(() => undefined)
		throw erro
	}
}

if (import.meta.main) {
	try {
		const { pacote, aab, faixa } = lerArgumentos(process.argv.slice(2))
		exigirMain((await Bun.$`git rev-parse --abbrev-ref HEAD`.text()).trim())
		const caminhoDaConta =
			process.env.PLAY_SERVICE_ACCOUNT ?? join(homedir(), '.android-keys/play-service-account.json')
		if (!existsSync(caminhoDaConta)) {
			throw new Error(`Falta a conta de serviço em ${caminhoDaConta}. Ver scripts/play/README.md.`)
		}
		const conta = JSON.parse(readFileSync(caminhoDaConta, 'utf8')) as ContaDeServico
		console.log(`Enviando ${aab} para ${pacote} (faixa ${faixa})...`)
		const versao = await enviar({ conta, pacote, faixa, aab: readFileSync(aab) })
		console.log(`Pronto: versionCode ${versao} na faixa ${faixa}.`)
	} catch (erro) {
		console.error((erro as Error).message)
		process.exit(1)
	}
}
