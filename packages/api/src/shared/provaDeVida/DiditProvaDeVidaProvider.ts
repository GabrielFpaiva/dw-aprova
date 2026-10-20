import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { avisoAssinado, corpoRecente, lerAviso } from './assinatura'
import type { ProvaDeVidaErrors } from './ProvaDeVidaErrors'
import {
	type AvisoConferido,
	type CabecalhosDoAviso,
	type DecisaoDaIdentidade,
	type EtapaDaDecisao,
	type ImagensDoDocumento,
	ProvaDeVidaProvider,
	type SessaoAberta,
} from './ProvaDeVidaProvider'

/** Quanto a API espera a Didit em cada chamada. Acima disso, o pedido é cortado e a tela de espera tenta de novo. */
export const TEMPO_DA_DIDIT_MS = 15_000
/**
 * O teto de uma imagem do documento: a foto de um RG ou de uma CNH tem poucos MB. Acima disso, a leitura para no teto
 * (revisão do plano, J12), em vez de pôr o arquivo inteiro na memória da API.
 */
export const MAIOR_IMAGEM_DA_DIDIT_BYTES = 20 * 1024 * 1024

interface EtapaDaDidit {
	status?: string
	score?: number | null
	front_image?: string | null
	back_image?: string | null
	warnings?: { risk?: string }[] | null
}
interface DecisaoDaDidit {
	status?: string
	id_verifications?: EtapaDaDidit[] | null
	liveness_checks?: EtapaDaDidit[] | null
	face_matches?: EtapaDaDidit[] | null
}

/** "Kyc Expired", "In Review", "APPROVED": a doc mostra as duas grafias. */
const normalizar = (s: string | undefined) => (s ?? '').trim().toUpperCase().replace(/\s+/g, '_')

/** O que a auditoria e a `prova_de_vida` guardam de cada etapa: o status, o score e os riscos. Nunca imagem. */
const etapa = (e: EtapaDaDidit | undefined): EtapaDaDecisao | null =>
	e
		? {
				status: e.status ?? '',
				score: typeof e.score === 'number' ? e.score : null,
				riscos: (e.warnings ?? []).map(w => w.risk ?? '').filter(Boolean),
			}
		: null

/**
 * Os detalhes nunca levam o link da sessão nem o da imagem (o pré-assinado é credencial, revisão J13): só a etapa, o
 * status HTTP e o nome do erro. O `erroParaOLog` já não imprime os detalhes; isto é para quem os ler noutro lugar.
 */
const indisponivel = (detalhe: { etapa: string; status?: number; erro?: unknown; motivo?: string }) =>
	new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_INDISPONIVEL', {
		etapa: detalhe.etapa,
		...(detalhe.status === undefined ? {} : { status: detalhe.status }),
		...(detalhe.motivo === undefined ? {} : { motivo: detalhe.motivo }),
		...(detalhe.erro instanceof Error ? { erro: detalhe.erro.name } : {}),
	})

/**
 * A Didit (didit.me), pelo fluxo hospedado (task 29, frente 4): a sessão de um workflow com o documento, a prova de
 * vida passiva e a comparação do rosto, que o app abre pelo SDK web. A decisão volta pela API (`GET …/decision/`) e
 * pelo aviso assinado; a sessão é apagada lá depois do resultado.
 *
 * Só o `vendor_data` (o id do cliente) e o CPF esperado do documento (R8) vão para a Didit. Erro de rede, de chave, de
 * limite, de crédito (que a Didit responde com 400) e o tempo esgotado viram `PROVA_DE_VIDA_INDISPONIVEL`: para o app,
 * "não foi possível agora". Toda chamada leva um `AbortSignal.timeout`, que corta o pedido de verdade (J12).
 *
 * As variáveis são lidas no construtor, com `=` e não `??=` (revisar-pr §11): nada herda um valor que não foi dado.
 */
@injectable()
export class DiditProvaDeVidaProvider extends ProvaDeVidaProvider {
	readonly nome = 'DIDIT' as const
	readonly configurado: boolean
	/** O `fetch`, trocável no teste. */
	buscar: typeof fetch = ((url: string, init?: RequestInit) => fetch(url, init)) as typeof fetch
	private readonly base: string
	private readonly chave: string
	private readonly workflow: string
	private readonly segredo: string

	constructor() {
		super()
		this.chave = process.env.DIDIT_API_KEY ?? ''
		this.workflow = process.env.DIDIT_WORKFLOW_ID ?? ''
		this.segredo = process.env.DIDIT_WEBHOOK_SECRET ?? ''
		this.base = (process.env.DIDIT_BASE_URL || 'https://verification.didit.me').replace(/\/$/, '')
		this.configurado = Boolean(this.chave && this.workflow && this.segredo)
	}

	private async pedir(caminho: string, etapaDoPedido: string, init: RequestInit = {}): Promise<Response> {
		const headers = new Headers(init.headers)
		headers.set('x-api-key', this.chave)
		if (init.body !== undefined) headers.set('content-type', 'application/json')
		try {
			return await this.buscar(`${this.base}${caminho}`, {
				...init,
				headers,
				signal: AbortSignal.timeout(TEMPO_DA_DIDIT_MS),
			})
		} catch (erro) {
			throw indisponivel({ etapa: etapaDoPedido, erro })
		}
	}

	private async lerDecisao(sessaoId: string): Promise<DecisaoDaDidit> {
		const r = await this.pedir(`/v3/session/${encodeURIComponent(sessaoId)}/decision/`, 'decisao')
		if (!r.ok) throw indisponivel({ etapa: 'decisao', status: r.status })
		try {
			return (await r.json()) as DecisaoDaDidit
		} catch (erro) {
			throw indisponivel({ etapa: 'decisao', erro })
		}
	}

	async abrirSessao({ clienteId, cpf }: { clienteId: string; cpf: string }): Promise<SessaoAberta> {
		const r = await this.pedir('/v3/session/', 'sessao', {
			method: 'POST',
			body: JSON.stringify({
				workflow_id: this.workflow,
				vendor_data: clienteId,
				// o fluxo hospedado em português do Brasil (`pt` é o genérico; docs.didit.me, supported-languages)
				language: 'pt-BR',
				expected_details: { identification_number: cpf, id_country: 'BRA' },
			}),
		})
		if (!r.ok) throw indisponivel({ etapa: 'sessao', status: r.status })
		const corpo = (await r.json().catch(() => ({}))) as { session_id?: string; url?: string }
		if (!corpo.session_id || !corpo.url)
			throw indisponivel({ etapa: 'sessao', motivo: 'resposta sem sessão' })
		return { sessaoId: corpo.session_id, url: corpo.url }
	}

	async decisao(sessaoId: string): Promise<DecisaoDaIdentidade> {
		const d = await this.lerDecisao(sessaoId)
		const etapas = {
			documento: etapa(d.id_verifications?.[0]),
			vida: etapa(d.liveness_checks?.[0]),
			rosto: etapa(d.face_matches?.[0]),
		}
		switch (normalizar(d.status)) {
			case 'APPROVED':
				return { final: true, status: 'APROVADA', resultado: 'CONFIRMADO', etapas }
			// o workflow decide sozinho; o `In Review` não devia aparecer e, se aparecer, conta como recusa (spec)
			case 'DECLINED':
			case 'IN_REVIEW': {
				const documentoRecusado = normalizar(d.id_verifications?.[0]?.status) === 'DECLINED'
				return {
					final: true,
					status: 'RECUSADA',
					resultado: documentoRecusado ? 'DOCUMENTO_NAO_CONFIRMADO' : 'ROSTO_NAO_CONFIRMADO',
					etapas,
				}
			}
			case 'EXPIRED':
			case 'KYC_EXPIRED':
			case 'ABANDONED':
				return { final: true, status: 'EXPIRADA', resultado: 'EXPIRADA', etapas }
			default:
				return { final: false }
		}
	}

	/** Relê a decisão para ter links novos (são de vida curta, plano P7). Sem a frente: `DOCUMENTO_SEM_IMAGEM` (P8). */
	async baixarDocumento(sessaoId: string): Promise<ImagensDoDocumento> {
		const documento = (await this.lerDecisao(sessaoId)).id_verifications?.[0]
		if (!documento?.front_image) throw new BaseError<ProvaDeVidaErrors>('DOCUMENTO_SEM_IMAGEM')
		const frente = await this.baixarImagem(documento.front_image)
		const verso = documento.back_image ? await this.baixarImagem(documento.back_image) : null
		return { frente, verso }
	}

	/** O link pré-assinado já carrega a autorização: a chave não vai junto. A leitura para no teto (J12). */
	private async baixarImagem(url: string): Promise<Uint8Array> {
		let r: Response
		try {
			r = await this.buscar(url, { signal: AbortSignal.timeout(TEMPO_DA_DIDIT_MS) })
		} catch (erro) {
			throw indisponivel({ etapa: 'imagem', erro })
		}
		if (!r.ok) throw indisponivel({ etapa: 'imagem', status: r.status })
		const declarado = Number(r.headers.get('content-length'))
		if (Number.isFinite(declarado) && declarado > MAIOR_IMAGEM_DA_DIDIT_BYTES) {
			await r.body?.cancel().catch(() => {})
			throw acimaDoTeto()
		}
		try {
			return await lerAteOTeto(r)
		} catch (erro) {
			if (erro instanceof BaseError) throw erro
			throw indisponivel({ etapa: 'imagem', erro })
		}
	}

	/**
	 * O template do rosto sai junto (`retain_face_embeddings: false`), seja qual for a política do console: é o que os
	 * termos prometem (revisor da #300).
	 */
	async apagarSessao(sessaoId: string): Promise<void> {
		const r = await this.pedir(`/v3/session/${encodeURIComponent(sessaoId)}/delete/`, 'exclusao', {
			method: 'DELETE',
			body: JSON.stringify({ retain_face_embeddings: false }),
		})
		// 404 é a repetição de uma exclusão que já deu certo
		if (!r.ok && r.status !== 404) throw indisponivel({ etapa: 'exclusao', status: r.status })
	}

	/**
	 * `POST /v3/users/delete/` (docs.didit.me, management-api/users/delete): qualquer chave ativa da aplicação pode
	 * chamar. O que não casa é pulado (`deleted: 0`), então repetir é seguro; o 503 não apaga nada e pede repetição.
	 */
	async apagarUsuario(clienteId: string): Promise<void> {
		const r = await this.pedir('/v3/users/delete/', 'usuario', {
			method: 'POST',
			body: JSON.stringify({ vendor_data_list: [clienteId] }),
		})
		if (!r.ok) throw indisponivel({ etapa: 'usuario', status: r.status })
	}

	/** A assinatura, o `X-Timestamp` e o horário assinado no corpo (review do Codex na #300). */
	conferirAviso(corpoCru: string, cabecalhos: CabecalhosDoAviso, agora: Date): AvisoConferido | null {
		return avisoAssinado(corpoCru, cabecalhos.assinatura, cabecalhos.horario, this.segredo, agora) &&
			corpoRecente(corpoCru, agora)
			? lerAviso(corpoCru)
			: null
	}
}

/**
 * A imagem acima do teto é do próprio arquivo: tentar de novo dá o mesmo erro, então não é `PROVA_DE_VIDA_INDISPONIVEL`
 * (que a decisão trata como passageira e deixa `AGUARDANDO`), e a decisão fecha `DOCUMENTO_NAO_CONFIRMADO` (J6
 * estreitado; teste da #300).
 */
const acimaDoTeto = () =>
	new BaseError<ProvaDeVidaErrors>('IMAGEM_ACIMA_DO_TETO', {
		etapa: 'imagem',
		tetoBytes: MAIOR_IMAGEM_DA_DIDIT_BYTES,
	})

/** Lê o corpo em pedaços e para no teto, cancelando o resto. */
async function lerAteOTeto(r: Response): Promise<Uint8Array> {
	if (!r.body) return new Uint8Array(await r.arrayBuffer())
	const leitor = r.body.getReader()
	const partes: Uint8Array[] = []
	let total = 0
	for (;;) {
		const { done, value } = await leitor.read()
		if (done) break
		total += value.byteLength
		if (total > MAIOR_IMAGEM_DA_DIDIT_BYTES) {
			await leitor.cancel().catch(() => {})
			throw acimaDoTeto()
		}
		partes.push(value)
	}
	const bytes = new Uint8Array(total)
	let offset = 0
	for (const p of partes) {
		bytes.set(p, offset)
		offset += p.byteLength
	}
	return bytes
}
