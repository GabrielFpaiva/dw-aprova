import { randomBytes } from 'node:crypto'
import type { ApplicationErrors } from '@identificacao/errors'
import { hashDe } from '@identificacao/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export const VALIDADE_DA_SESSAO_MS = 30 * 24 * 60 * 60_000

export interface SessaoProps {
	id: string
	clienteId: string
	refreshHash: string
	expiraEm: Date
	revogadaEm: Date | null
	substituidaPor: string | null
}

const novoRefresh = () => randomBytes(32).toString('base64url')

/**
 * A sessão do app (decisão de 15/10): o refresh token de 30 dias que renova o token curto sem pedir código.
 *
 * Rotação: cada renovação cria a sessão seguinte e marca esta como substituída. A detecção de reaproveitamento
 * (um refresh substituído usado de novo derruba todas as sessões do cliente) é do usecase `RenovarSessao`, porque
 * revoga linhas que esta entidade não tem; aqui a substituída só recusa.
 */
export class SessaoDoApp extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: string,
		readonly refreshHash: string,
		readonly expiraEm: Date,
		private revogadaEm: Date | null,
		private substituidaPor: string | null,
	) {
		super(id)
	}

	static abrir(clienteId: string, agora: Date): { sessao: SessaoDoApp; refreshToken: string } {
		const refreshToken = novoRefresh()
		const sessao = new SessaoDoApp(
			new Id(),
			clienteId,
			hashDe(refreshToken),
			new Date(agora.getTime() + VALIDADE_DA_SESSAO_MS),
			null,
			null,
		)
		return { sessao, refreshToken }
	}

	static restore(p: SessaoProps): SessaoDoApp {
		return new SessaoDoApp(
			new Id(p.id),
			p.clienteId,
			p.refreshHash,
			p.expiraEm,
			p.revogadaEm,
			p.substituidaPor,
		)
	}

	get foiSubstituida(): boolean {
		return this.substituidaPor !== null
	}

	/**
	 * Nem revogada nem vencida (no instante exato do vencimento ainda vale). Não olha a substituição: é o que o
	 * `RenovarSessao` pergunta a uma sessão já substituída para saber se o reuso ainda é um alarme.
	 */
	vigente(agora: Date): boolean {
		return this.revogadaEm === null && agora <= this.expiraEm
	}

	renovar(agora: Date): { seguinte: SessaoDoApp; refreshToken: string } {
		if (this.foiSubstituida || !this.vigente(agora)) throw new BaseError<ApplicationErrors>('SESSAO_INVALIDA')
		const { sessao: seguinte, refreshToken } = SessaoDoApp.abrir(this.clienteId, agora)
		this.substituidaPor = seguinte.id.value
		return { seguinte, refreshToken }
	}

	revogar(agora: Date): void {
		this.revogadaEm ??= agora
	}

	props(): SessaoProps {
		return {
			id: this.id.value,
			clienteId: this.clienteId,
			refreshHash: this.refreshHash,
			expiraEm: this.expiraEm,
			revogadaEm: this.revogadaEm,
			substituidaPor: this.substituidaPor,
		}
	}
}
