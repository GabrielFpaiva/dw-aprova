import { randomBytes } from 'node:crypto'
import type { ApplicationErrors } from '@identificacao/errors'
import { hashDe } from '@identificacao/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export const VALIDADE_DA_SESSAO_MS = 30 * 24 * 60 * 60_000

/**
 * A renovação repetida que não é alarme (decisão do Gabriel, 16/10): o app manda o refresh, a resposta se perde
 * na rede e ele tenta de novo com o mesmo. Nesses 10 minutos, se a seguinte ainda não foi usada, a repetição
 * ganha um par novo e a seguinte de antes cai, sem derrubar as outras sessões. Eram 30 s até 24/11: o iPhone
 * suspende o app no meio da renovação, o cliente volta minutos depois com o refresh de antes, e o alarme o mandava
 * ao CPF (queixa de 24/11). Quem roubar o refresh ganha 10 min em vez de 30 s, e ainda assim derruba a seguinte do
 * dono, sem ganhar uma sessão paralela.
 */
export const TOLERANCIA_DA_REPETICAO_MS = 10 * 60_000

export interface SessaoProps {
	id: string
	clienteId: string
	refreshHash: string
	expiraEm: Date
	revogadaEm: Date | null
	substituidaPor: string | null
	criadaEm: Date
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
		readonly criadaEm: Date,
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
			agora,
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
			p.criadaEm,
		)
	}

	get foiSubstituida(): boolean {
		return this.substituidaPor !== null
	}

	/** O id da sessão que substituiu esta, ou `null`. */
	get seguinteId(): string | null {
		return this.substituidaPor
	}

	/**
	 * Esta já foi substituída por `seguinte`, e a repetição cabe na tolerância: as duas vigentes, a seguinte nunca
	 * usada (não foi substituída) e nascida há no máximo 10 minutos. Fora disso, o reuso é alarme.
	 */
	toleraRepeticao(seguinte: SessaoDoApp, agora: Date): boolean {
		return (
			this.substituidaPor === seguinte.id.value &&
			this.vigente(agora) &&
			seguinte.vigente(agora) &&
			!seguinte.foiSubstituida &&
			agora.getTime() - seguinte.criadaEm.getTime() <= TOLERANCIA_DA_REPETICAO_MS
		)
	}

	/** A repetição tolerada: a seguinte de antes cai e esta passa a apontar para uma nova. */
	renovarNaRepeticao(seguinte: SessaoDoApp, agora: Date): { seguinte: SessaoDoApp; refreshToken: string } {
		if (!this.toleraRepeticao(seguinte, agora)) throw new BaseError<ApplicationErrors>('SESSAO_INVALIDA')
		seguinte.revogar(agora)
		const { sessao: nova, refreshToken } = SessaoDoApp.abrir(this.clienteId, agora)
		this.substituidaPor = nova.id.value
		return { seguinte: nova, refreshToken }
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
			criadaEm: this.criadaEm,
		}
	}
}
