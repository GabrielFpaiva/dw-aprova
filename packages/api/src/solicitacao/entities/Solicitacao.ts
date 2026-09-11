import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { ESTADOS_DECIDIDOS, EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import type { DomainErrors } from '@solicitacao/errors'

export interface SolicitacaoProps {
	id: string
	negociacaoId: string
	tipo: TipoSolicitacao
	solicitanteId: string
	motivo: string
	estado: EstadoSolicitacao
	unidadeNovaId: string | null
	decisorId: string | null
	motivoDecisao: string | null
	decididaEm: Date | null
	/**
	 * Obrigatório, sem fallback: é o que a fila do administrador usa para mostrar a idade da
	 * solicitação enquanto a expiração automática não existe (adiada para o `pg_cron`). Um
	 * `?? new Date()` aqui inventaria "criada agora" para uma linha sem data — a mais velha
	 * pareceria a mais nova, o oposto do que este campo existe para fazer.
	 */
	criadaEm: Date
}

export type NovaSolicitacao = Pick<
	SolicitacaoProps,
	'negociacaoId' | 'tipo' | 'solicitanteId' | 'motivo' | 'unidadeNovaId'
>

/**
 * O que o corretor pede e o administrador decide.
 *
 * A entidade guarda a decisão; mover unidade e encerrar negociação é trabalho do usecase, na
 * mesma transação — são outros agregados.
 */
export class Solicitacao extends AggregateRoot {
	private constructor(
		id: Id,
		readonly negociacaoId: Id,
		readonly tipo: TipoSolicitacao,
		readonly solicitanteId: Id,
		readonly motivo: string,
		readonly unidadeNovaId: Id | null,
		private estadoAtual: EstadoSolicitacao,
		private decisor: Id | null,
		private motivoDaDecisao: string | null,
		private decidida: Date | null,
		readonly criadaEm: Date,
	) {
		super(id)
	}

	static criar(props: NovaSolicitacao): Solicitacao {
		if (props.motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO', { tipo: props.tipo })
		}

		return Solicitacao.restore({
			...props,
			id: new Id().value,
			estado: EstadoSolicitacao.PENDENTE,
			decisorId: null,
			motivoDecisao: null,
			decididaEm: null,
			criadaEm: new Date(),
		})
	}

	/**
	 * Ressuscita do banco revalidando o que `criar` e as decisões garantem. `criar` passa por
	 * aqui de propósito: a forma válida é uma só, e duplicá-la deixaria os dois caminhos
	 * divergirem na primeira mudança.
	 */
	static restore(props: SolicitacaoProps): Solicitacao {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('SOLICITACAO_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(TipoSolicitacao).includes(props.tipo)) {
			corromper('tipo desconhecido', props.tipo)
		}
		if (!Object.values(EstadoSolicitacao).includes(props.estado)) {
			corromper('estado desconhecido', props.estado)
		}

		/** A unidade nova é o que a troca pede; no cancelamento ela não significaria nada. */
		const ehTroca = props.tipo === TipoSolicitacao.TROCA_DE_UNIDADE
		if (ehTroca && props.unidadeNovaId === null) {
			corromper('troca exige unidade nova', props.unidadeNovaId)
		}
		if (!ehTroca && props.unidadeNovaId !== null) {
			corromper(`${props.tipo} não admite unidade nova`, props.unidadeNovaId)
		}

		const decidida = ESTADOS_DECIDIDOS.has(props.estado)
		if (decidida && (props.decisorId === null || props.decididaEm === null)) {
			corromper('solicitação decidida exige decisor e data', props.estado)
		}
		if (!decidida && (props.decisorId !== null || props.decididaEm !== null)) {
			corromper('solicitação pendente não tem decisor nem data', props.estado)
		}

		if (props.estado === EstadoSolicitacao.RECUSADA) {
			const temMotivo = props.motivoDecisao !== null && props.motivoDecisao.trim() !== ''
			if (!temMotivo) corromper('recusa exige motivo', props.motivoDecisao)
		}

		return new Solicitacao(
			new Id(props.id),
			new Id(props.negociacaoId),
			props.tipo,
			new Id(props.solicitanteId),
			props.motivo,
			props.unidadeNovaId !== null ? new Id(props.unidadeNovaId) : null,
			props.estado,
			props.decisorId !== null ? new Id(props.decisorId) : null,
			props.motivoDecisao,
			props.decididaEm,
			props.criadaEm,
		)
	}

	get estado(): EstadoSolicitacao {
		return this.estadoAtual
	}

	get decisorId(): Id | null {
		return this.decisor
	}

	get motivoDecisao(): string | null {
		return this.motivoDaDecisao
	}

	get decididaEm(): Date | null {
		return this.decidida
	}

	get estaPendente(): boolean {
		return this.estadoAtual === EstadoSolicitacao.PENDENTE
	}

	aprovar(decisorId: string): void {
		this.decidir(EstadoSolicitacao.APROVADA, decisorId, null)
	}

	recusar(decisorId: string, motivo: string): void {
		this.exigirPendente()
		if (motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO', { solicitacaoId: this.id.value })
		}
		this.decidir(EstadoSolicitacao.RECUSADA, decisorId, motivo)
	}

	/** A saída do próprio solicitante, sem passar pelo administrador. */
	cancelar(solicitanteId: string): void {
		this.decidir(EstadoSolicitacao.CANCELADA, solicitanteId, null)
	}

	private decidir(estado: EstadoSolicitacao, quem: string, motivo: string | null): void {
		this.exigirPendente()
		this.estadoAtual = estado
		this.decisor = new Id(quem)
		this.motivoDaDecisao = motivo
		this.decidida = new Date()
	}

	private exigirPendente(): void {
		if (!this.estaPendente) {
			throw new BaseError<DomainErrors>('SOLICITACAO_JA_DECIDIDA', {
				id: this.id.value,
				estado: this.estadoAtual,
			})
		}
	}
}
