import type { DomainErrors } from '@pre-analise/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface PreAnaliseProps {
	id: string
	clienteId: string
	correspondenteId: string | null
	abertaEm: Date
	encerradaEm: Date | null
	reaberturas: number
}

/**
 * A pré-análise do correspondente (task 106.5): enquanto está aberta, o correspondente dela alcança os documentos do
 * onboarding do cliente. Quem decide abrir ou encerrar é `reavaliarPreAnalise`, pelo predicado `preAnaliseAberta`
 * (E-4); a entidade só guarda as transições válidas.
 *
 * Encerrada guarda o último correspondente: a reabertura fica com ele se ele seguir ativo e disponível (E-4).
 *
 * Reabrir conta a espera de novo (`abertaEm` passa a ser a reabertura): o "há quanto tempo" da C01 é o tempo desta
 * espera, não o da primeira, e a fila das órfãs (E-3b, `aberta_em, id`) põe primeiro quem espera há mais tempo agora.
 * A primeira abertura não se perde para a contagem: `reaberturas` diz quantas vezes ela voltou.
 */
export class PreAnalise extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		private correspondente: Id | null,
		private abertura: Date,
		private encerramento: Date | null,
		private vezesReaberta: number,
	) {
		super(id)
	}

	static abrir({
		clienteId,
		correspondenteId,
		agora,
	}: {
		clienteId: string
		correspondenteId: string | null
		agora: Date
	}): PreAnalise {
		return new PreAnalise(
			new Id(),
			new Id(clienteId),
			correspondenteId === null ? null : new Id(correspondenteId),
			agora,
			null,
			0,
		)
	}

	static restore(props: PreAnaliseProps): PreAnalise {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('PRE_ANALISE_CORROMPIDA', { id: props.id, motivo, valor })
		}
		if (!Number.isInteger(props.reaberturas) || props.reaberturas < 0) {
			corromper('reaberturas inválido', props.reaberturas)
		}
		if (props.encerradaEm !== null && props.encerradaEm.getTime() < props.abertaEm.getTime()) {
			corromper('encerrada antes de abrir', props.encerradaEm)
		}
		return new PreAnalise(
			new Id(props.id),
			new Id(props.clienteId),
			props.correspondenteId === null ? null : new Id(props.correspondenteId),
			props.abertaEm,
			props.encerradaEm,
			props.reaberturas,
		)
	}

	get aberta(): boolean {
		return this.encerramento === null
	}

	get correspondenteId(): string | null {
		return this.correspondente?.value ?? null
	}

	get abertaEm(): Date {
		return this.abertura
	}

	get encerradaEm(): Date | null {
		return this.encerramento
	}

	get reaberturas(): number {
		return this.vezesReaberta
	}

	/** Dá a pré-análise aberta a um correspondente (a órfã que a reavaliação ou o Gerente atribuiu, E-3b). */
	atribuir(correspondenteId: string): void {
		this.exigirAberta('atribuir')
		this.correspondente = new Id(correspondenteId)
	}

	/** O correspondente saiu (desativado ou sem o papel, E-11): a aberta fica órfã até a próxima reavaliação achar alguém ou o Gerente a atribuir (E-3b). */
	ficarSemCorrespondente(): void {
		this.exigirAberta('ficarSemCorrespondente')
		this.correspondente = null
	}

	/**
	 * Nunca antes da abertura: um relógio fixado antes de outra transação reabrir gravaria `encerrada_em < aberta_em`,
	 * que o `restore` recusa, e a linha não voltaria mais do banco (review do f2c59c10). O horário fica preso na
	 * abertura em vez de lançar: encerrar continua certo, só o relógio de quem chamou estava atrás.
	 */
	encerrar(agora: Date): void {
		this.exigirAberta('encerrar')
		this.encerramento = agora.getTime() < this.abertura.getTime() ? this.abertura : agora
	}

	/** `correspondenteId` nulo reabre órfã: ninguém ativo e disponível (E-3b). */
	reabrir(correspondenteId: string | null, agora: Date): void {
		if (this.aberta) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA', { acao: 'reabrir', aberta: true })
		}
		this.correspondente = correspondenteId === null ? null : new Id(correspondenteId)
		this.abertura = agora
		this.encerramento = null
		this.vezesReaberta += 1
	}

	toProps(): PreAnaliseProps {
		return {
			id: this.id.value,
			clienteId: this.clienteId.value,
			correspondenteId: this.correspondenteId,
			abertaEm: this.abertura,
			encerradaEm: this.encerramento,
			reaberturas: this.vezesReaberta,
		}
	}

	private exigirAberta(acao: string): void {
		if (!this.aberta) throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA', { acao, aberta: false })
	}
}
