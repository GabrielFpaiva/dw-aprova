import { EstadoLead } from '@lead/enums'
import type { DomainErrors } from '@lead/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/**
 * RECUPERADO é destino de toda etapa não terminal, e só se alcança pela `liberar()`, que
 * exige motivo — `registrarContato()` recusa esse destino de propósito. Recuperar sem motivo
 * é exatamente o rastro de que a regra de auditoria não abre mão, e desde a migration 0007 o
 * banco também recusa: ver o CHECK `lead_recuperado_exige_rastro`.
 *
 * SEM_POSSIBILIDADE volta para CONTATO_PENDENTE porque a tela chama esse estado de "sem
 * possibilidade no momento" — é decisão sobre agora, não sobre sempre.
 */
const TRANSICOES: Record<EstadoLead, EstadoLead[]> = {
	[EstadoLead.NOVO]: [EstadoLead.CONTATO_PENDENTE, EstadoLead.RECUPERADO, EstadoLead.SEM_POSSIBILIDADE],
	[EstadoLead.CONTATO_PENDENTE]: [
		EstadoLead.CONTATO_REALIZADO,
		EstadoLead.RECUPERADO,
		EstadoLead.SEM_POSSIBILIDADE,
	],
	[EstadoLead.CONTATO_REALIZADO]: [
		EstadoLead.EM_AVALIACAO,
		EstadoLead.RECUPERADO,
		EstadoLead.SEM_POSSIBILIDADE,
	],
	[EstadoLead.EM_AVALIACAO]: [EstadoLead.RECUPERADO, EstadoLead.SEM_POSSIBILIDADE],
	[EstadoLead.RECUPERADO]: [],
	[EstadoLead.SEM_POSSIBILIDADE]: [EstadoLead.CONTATO_PENDENTE],
}

export interface LeadProps {
	id: string
	clienteId: string
	estado: EstadoLead
	motivoLiberacao: string | null
	liberadoPor: string | null
	liberadoEm: Date | null
}

export class Lead extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		private estadoAtual: EstadoLead,
		private motivo: string | null,
		private autor: Id | null,
		private quando: Date | null,
	) {
		super(id)
	}

	static create({ clienteId }: { clienteId: string }): Lead {
		return new Lead(new Id(), new Id(clienteId), EstadoLead.NOVO, null, null, null)
	}

	static restore(props: LeadProps): Lead {
		return new Lead(
			new Id(props.id),
			new Id(props.clienteId),
			props.estado,
			props.motivoLiberacao,
			props.liberadoPor ? new Id(props.liberadoPor) : null,
			props.liberadoEm,
		)
	}

	get estado(): EstadoLead {
		return this.estadoAtual
	}

	get motivoLiberacao(): string | null {
		return this.motivo
	}

	get liberadoPor(): Id | null {
		return this.autor
	}

	get liberadoEm(): Date | null {
		return this.quando
	}

	/**
	 * A transição é checada antes da regra do motivo: de RECUPERADO ou SEM_POSSIBILIDADE não
	 * existe caminho para RECUPERADO, e a resposta honesta ali é TRANSICAO_INVALIDA (409).
	 * Responder LIBERACAO_EXIGE_MOTIVO (422) prometeria que informar um motivo resolveria.
	 */
	registrarContato(destino: EstadoLead): void {
		this.garantirTransicao(destino)

		if (destino === EstadoLead.RECUPERADO) {
			throw new BaseError<DomainErrors>('LIBERACAO_EXIGE_MOTIVO')
		}
		this.transicionar(destino)
	}

	encerrarSemPossibilidade(): void {
		this.transicionar(EstadoLead.SEM_POSSIBILIDADE)
	}

	liberar({ motivo, usuarioId }: { motivo: string; usuarioId: string }): void {
		const limpo = motivo.trim()
		if (limpo.length === 0) {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO')
		}
		this.transicionar(EstadoLead.RECUPERADO)
		this.motivo = limpo
		this.autor = new Id(usuarioId)
		this.quando = new Date()
	}

	private garantirTransicao(destino: EstadoLead): void {
		if (!TRANSICOES[this.estadoAtual].includes(destino)) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
	}

	private transicionar(destino: EstadoLead): void {
		this.garantirTransicao(destino)
		this.estadoAtual = destino
	}
}
