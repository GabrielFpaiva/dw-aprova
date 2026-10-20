import type { DomainErrors } from '@identidade/errors'
import { INTERVALO_DA_CONSULTA_MS } from '@identidade/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import {
	type DecisaoFinal,
	type EtapaDaDecisao,
	RESULTADOS_DA_IDENTIDADE,
	type ResultadoDaIdentidade,
} from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'

export type SituacaoDaIdentidade = 'AGUARDANDO' | ResultadoDaIdentidade
export const SITUACOES_DA_IDENTIDADE = ['AGUARDANDO', ...RESULTADOS_DA_IDENTIDADE] as const

export interface SessaoDeIdentidadeProps {
	id: string
	clienteId: string
	sessaoDidit: string
	criadaEm: Date
	consentimentoVersao: string
	status: DecisaoFinal['status'] | null
	resultado: ResultadoDaIdentidade | null
	scores: DecisaoFinal['etapas'] | null
	ultimoEventoId: string | null
	consultadaEm: Date | null
	decididaEm: Date | null
	apagadaNaDiditEm: Date | null
}

/**
 * Uma sessão de verificação na Didit (task 29, frente 4). Guarda a prova do consentimento da 04A (R6), o que a
 * decisão disse (status, score e riscos de cada etapa, nunca imagem) e se a sessão já foi apagada lá.
 */
export class SessaoDeIdentidade extends AggregateRoot {
	private constructor(private p: SessaoDeIdentidadeProps) {
		super(new Id(p.id))
	}

	static abrir(a: { clienteId: string; sessaoDidit: string; consentimentoVersao: string; agora: Date }) {
		return new SessaoDeIdentidade({
			id: new Id().value,
			clienteId: a.clienteId,
			sessaoDidit: a.sessaoDidit,
			criadaEm: a.agora,
			consentimentoVersao: a.consentimentoVersao,
			status: null,
			resultado: null,
			scores: null,
			ultimoEventoId: null,
			consultadaEm: null,
			decididaEm: null,
			apagadaNaDiditEm: null,
		})
	}

	static restore(p: SessaoDeIdentidadeProps): SessaoDeIdentidade {
		if (p.resultado !== null && !(RESULTADOS_DA_IDENTIDADE as readonly string[]).includes(p.resultado)) {
			throw new BaseError<DomainErrors>('SESSAO_CORROMPIDA', { id: p.id, resultado: p.resultado })
		}
		if ((p.resultado === null) !== (p.decididaEm === null)) {
			throw new BaseError<DomainErrors>('SESSAO_CORROMPIDA', { id: p.id, motivo: 'resultado sem decisão' })
		}
		return new SessaoDeIdentidade({ ...p })
	}

	props(): SessaoDeIdentidadeProps {
		return { ...this.p }
	}

	get clienteId(): Id {
		return new Id(this.p.clienteId)
	}

	get sessaoDidit(): string {
		return this.p.sessaoDidit
	}

	get criadaEm(): Date {
		return this.p.criadaEm
	}

	get decidida(): boolean {
		return this.p.decididaEm !== null
	}

	get situacao(): SituacaoDaIdentidade {
		return this.p.resultado ?? 'AGUARDANDO'
	}

	get pendenteDeApagar(): boolean {
		return this.decidida && this.p.apagadaNaDiditEm === null
	}

	decidir(decisao: DecisaoFinal, agora: Date): void {
		if (this.decidida) throw new BaseError<DomainErrors>('SESSAO_JA_DECIDIDA', { id: this.p.id })
		this.p = {
			...this.p,
			status: decisao.status,
			resultado: decisao.resultado,
			scores: decisao.etapas,
			decididaEm: agora,
		}
	}

	jaRecebeu(eventoId: string): boolean {
		return this.p.ultimoEventoId === eventoId
	}

	registrarAviso(eventoId: string): void {
		this.p = { ...this.p, ultimoEventoId: eventoId }
	}

	podeConsultar(agora: Date): boolean {
		return (
			this.p.consultadaEm === null ||
			agora.getTime() - this.p.consultadaEm.getTime() >= INTERVALO_DA_CONSULTA_MS
		)
	}

	marcarConsulta(agora: Date): void {
		this.p = { ...this.p, consultadaEm: agora }
	}

	marcarApagada(agora: Date): void {
		this.p = { ...this.p, apagadaNaDiditEm: agora }
	}
}

export type { EtapaDaDecisao }
