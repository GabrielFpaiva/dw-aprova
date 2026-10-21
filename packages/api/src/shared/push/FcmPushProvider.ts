import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import type { PushErrors } from './PushErrors'
import { type EnvioDePush, PushProvider, type ResultadoDoPush, validarToken } from './PushProvider'

const ESCOPO = 'https://www.googleapis.com/auth/firebase.messaging'
const AUDIENCIA = 'https://oauth2.googleapis.com/token'
/** O access token do Google vale 1 h; renovamos antes para não perder corrida com o relógio. */
const FOLGA_DA_RENOVACAO_MS = 5 * 60_000

interface ContaDeServico {
	project_id: string
	client_email: string
	private_key: string
}

interface RespostaDeToken {
	access_token?: string
	expires_in?: number
	error_description?: string
}

interface RespostaDeEnvio {
	error?: { status?: string; message?: string; details?: { errorCode?: string }[] }
}

/**
 * O único código que prova que o aparelho não existe mais: `UNREGISTERED`, no `errorCode`
 * específico do FCM, dentro de `details`. É o app desinstalado ou o token rotacionado.
 *
 * **Não se olha o `status` do topo.** Ele descreve a requisição inteira: um `INVALID_ARGUMENT`
 * ali pode ser payload malformado ou caminho de projeto errado, e tratar isso como token morto
 * apagaria dispositivos válidos por causa de um erro de configuração nosso. Apagar registro de
 * gente é destrutivo e não tem volta — na dúvida, o envio falha e o aviso continua retentável.
 */
const TOKEN_MORTO = 'UNREGISTERED'

function base64url(dados: ArrayBuffer | string): string {
	const bytes = typeof dados === 'string' ? new TextEncoder().encode(dados) : new Uint8Array(dados)
	return btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '')
}

/**
 * O prazo vira TTL no Android e no push web, e o link vira o destino do toque no navegador. Sem os
 * dois, a mensagem fica como sempre foi.
 */
function prazoELink(envio: EnvioDePush): Record<string, unknown> {
	if (!envio.validoAte && !envio.link) return {}
	const comPrazo = envio.validoAte !== undefined
	const segundos = comPrazo ? Math.max(0, Math.floor((envio.validoAte.getTime() - Date.now()) / 1000)) : 0

	return {
		...(comPrazo ? { android: { ttl: `${segundos}s` } } : {}),
		webpush: {
			...(comPrazo ? { headers: { TTL: String(segundos) } } : {}),
			...(envio.link ? { fcm_options: { link: envio.link } } : {}),
		},
	}
}

/** O PEM do service account vem com `\n` escapado quando passa por variável de ambiente. */
function pemParaPkcs8(pem: string): ArrayBuffer {
	const corpo = pem
		.replace(/\\n/g, '\n')
		.replace(/-----BEGIN PRIVATE KEY-----/, '')
		.replace(/-----END PRIVATE KEY-----/, '')
		.replace(/\s/g, '')
	const binario = atob(corpo)
	const bytes = new Uint8Array(binario.length)
	for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i)
	return bytes.buffer
}

/**
 * O transporte de push do app do cliente, pela HTTP v1 do Firebase Cloud Messaging.
 *
 * **Por que FCM, e não uma escolha entre dois.** A spec de arquitetura de 02/09 fechou a
 * casca do app em Capacitor, e no Android não existe push fora do FCM — é o transporte da
 * plataforma. Expo Push, que o backlog de infra listava como alternativa, é do ecossistema
 * Expo e não se aplica a Capacitor. No iOS o `@capacitor/push-notifications` fala APNs, e o
 * FCM faz essa ponte com a chave `.p8` cadastrada no projeto do Firebase, o que mantém um
 * caminho só no servidor.
 *
 * **O Firebase entra como transporte, não como plataforma.** Nada de Firestore, Auth ou
 * Storage: o Supabase segue sendo banco, autenticação e arquivos. O que este adaptador usa
 * é uma credencial e um endpoint.
 *
 * **Ainda não há credencial provisionada nem app para receber.** Esta classe existe pronta
 * para o dia em que houver: enquanto `FCM_SERVICE_ACCOUNT` não estiver no ambiente, o registro
 * (`shared/registry.ts`) entrega o `PushNaoConfigurado`, que falha todo envio e mantém o aviso
 * retentável — nunca o mock, que fingiria entrega em produção.
 */
@injectable()
export class FcmPushProvider extends PushProvider {
	private readonly conta: ContaDeServico
	private token?: { valor: string; expiraEm: number }

	constructor() {
		super()

		const bruto = process.env.FCM_SERVICE_ACCOUNT
		if (!bruto) {
			throw new BaseError<PushErrors>('PUSH_NAO_CONFIGURADO', {
				dica: 'Defina FCM_SERVICE_ACCOUNT com o JSON da conta de serviço do Firebase',
			})
		}

		const lido = ((): ContaDeServico | null => {
			try {
				return JSON.parse(bruto) as ContaDeServico
			} catch {
				return null
			}
		})()

		if (!lido?.project_id || !lido.client_email || !lido.private_key) {
			throw new BaseError<PushErrors>('PUSH_NAO_CONFIGURADO', {
				dica: 'FCM_SERVICE_ACCOUNT precisa de project_id, client_email e private_key',
			})
		}

		this.conta = lido
	}

	async enviar(envio: EnvioDePush): Promise<ResultadoDoPush> {
		validarToken(envio.token)

		const acesso = await this.acessoValido()
		const url = `https://fcm.googleapis.com/v1/projects/${this.conta.project_id}/messages:send`

		const resposta = await tryCatchAsync(() =>
			fetch(url, {
				method: 'POST',
				headers: { authorization: `Bearer ${acesso}`, 'content-type': 'application/json' },
				body: JSON.stringify({
					message: {
						token: envio.token,
						notification: { title: envio.titulo, body: envio.corpo },
						...(envio.dados ? { data: envio.dados } : {}),
						...prazoELink(envio),
					},
				}),
			}),
		)

		if (!resposta.data) {
			throw new BaseError<PushErrors>('FALHA_NO_ENVIO', { causa: resposta.error })
		}

		if (resposta.data.ok) return 'ENTREGUE'

		const corpo = await tryCatchAsync(() => resposta.data.json() as Promise<RespostaDeEnvio>)
		const status = corpo.data?.error?.status
		const detalhe = corpo.data?.error?.details?.find(d => d.errorCode)?.errorCode

		if (detalhe === TOKEN_MORTO) return 'TOKEN_MORTO'

		throw new BaseError<PushErrors>('FALHA_NO_ENVIO', {
			status: resposta.data.status,
			codigo: status ?? detalhe,
			message: corpo.data?.error?.message,
		})
	}

	/** O access token em cache, ou um novo quando falta menos que a folga para expirar. */
	private async acessoValido(): Promise<string> {
		if (this.token && this.token.expiraEm - FOLGA_DA_RENOVACAO_MS > Date.now()) {
			return this.token.valor
		}

		const agora = Math.floor(Date.now() / 1000)
		const cabecalho = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
		const corpo = base64url(
			JSON.stringify({
				iss: this.conta.client_email,
				scope: ESCOPO,
				aud: AUDIENCIA,
				iat: agora,
				exp: agora + 3600,
			}),
		)

		const chave = await crypto.subtle.importKey(
			'pkcs8',
			pemParaPkcs8(this.conta.private_key),
			{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
			false,
			['sign'],
		)
		const assinatura = await crypto.subtle.sign(
			'RSASSA-PKCS1-v1_5',
			chave,
			new TextEncoder().encode(`${cabecalho}.${corpo}`),
		)
		const jwt = `${cabecalho}.${corpo}.${base64url(assinatura)}`

		const resposta = await tryCatchAsync(() =>
			fetch(AUDIENCIA, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams({
					grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
					assertion: jwt,
				}),
			}),
		)

		if (!resposta.data?.ok) {
			throw new BaseError<PushErrors>('FALHA_NO_ENVIO', {
				etapa: 'troca do JWT por access token',
				causa: resposta.error,
				status: resposta.data?.status,
			})
		}

		const lido = await tryCatchAsync(() => resposta.data.json() as Promise<RespostaDeToken>)
		if (!lido.data?.access_token) {
			throw new BaseError<PushErrors>('FALHA_NO_ENVIO', {
				etapa: 'troca do JWT por access token',
				message: lido.data?.error_description,
			})
		}

		this.token = {
			valor: lido.data.access_token,
			expiraEm: Date.now() + (lido.data.expires_in ?? 3600) * 1000,
		}
		return this.token.valor
	}
}
