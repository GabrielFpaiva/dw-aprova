import { ESTADOS_TERMINAIS, EstadoInteresse, ORDEM } from '@interesse/enums'
import type { DomainErrors } from '@interesse/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface InteresseProps {
	id: string
	clienteId: string
	unidadeId: string
	corretorId: string | null
	estado: EstadoInteresse
	observacao: string | null
	encerradoEm: Date | null
}

export interface NovoInteresse {
	clienteId: string
	unidadeId: string
	corretorId: string | null
	observacao?: string | null
}

/**
 * O interesse do cliente numa unidade, do toque no app até o desfecho.
 *
 * Não toca no estoque: a unidade segue `DISPONIVEL` com N interesses em cima. Quem a
 * bloqueia é `IniciarNegociacao`, e é ele também quem chama `converter()` aqui.
 */
export class Interesse extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		readonly unidadeId: Id,
		readonly corretorId: Id | null,
		private estadoAtual: EstadoInteresse,
		private observacaoAtual: string | null,
		private encerrado: Date | null,
	) {
		super(id)
	}

	static criar(props: NovoInteresse): Interesse {
		return new Interesse(
			new Id(),
			new Id(props.clienteId),
			new Id(props.unidadeId),
			props.corretorId ? new Id(props.corretorId) : null,
			EstadoInteresse.RECEBIDO,
			props.observacao ?? null,
			null,
		)
	}

	/** Ressuscita do banco revalidando o que `criar` e as transições garantem. */
	static restore(props: InteresseProps): Interesse {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('INTERESSE_CORROMPIDO', { id: props.id, motivo, valor })
		}

		if (!Object.values(EstadoInteresse).includes(props.estado)) {
			corromper('estado desconhecido', props.estado)
		}

		const terminal = ESTADOS_TERMINAIS.has(props.estado)
		if (terminal && props.encerradoEm === null) {
			corromper(`${props.estado} exige data de encerramento`, props.encerradoEm)
		}
		if (!terminal && props.encerradoEm !== null) {
			corromper(`${props.estado} não admite data de encerramento`, props.encerradoEm)
		}

		return new Interesse(
			new Id(props.id),
			new Id(props.clienteId),
			new Id(props.unidadeId),
			props.corretorId !== null ? new Id(props.corretorId) : null,
			props.estado,
			props.observacao,
			props.encerradoEm,
		)
	}

	get estado(): EstadoInteresse {
		return this.estadoAtual
	}

	get observacao(): string | null {
		return this.observacaoAtual
	}

	get encerradoEm(): Date | null {
		return this.encerrado
	}

	get estaVivo(): boolean {
		return !ESTADOS_TERMINAIS.has(this.estadoAtual)
	}

	/** Um passo na `ORDEM`, e só. */
	avancar(): void {
		const posicao = ORDEM.indexOf(this.estadoAtual)
		const proximo = posicao >= 0 ? ORDEM[posicao + 1] : undefined

		if (!proximo) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
				de: this.estadoAtual,
				motivo: 'não há próxima etapa',
			})
		}

		this.estadoAtual = proximo
	}

	/**
	 * O "Atender" da fila do corretor (B05): do interesse recebido, o contato; depois do contato ou
	 * da visita, a unidade escolhida. Nunca leva a `VISITA_AGENDADA`: quem leva é o agendamento da
	 * visita (`AgendarVisita`), e o `avancar()` por clique marcava "visita agendada" sem visita
	 * nenhuma (anexo B da supertask de 29/09, item 21).
	 */
	atender(): void {
		if (this.estadoAtual === EstadoInteresse.RECEBIDO) {
			this.estadoAtual = EstadoInteresse.CONTATO_REALIZADO
			return
		}
		if (
			this.estadoAtual === EstadoInteresse.CONTATO_REALIZADO ||
			this.estadoAtual === EstadoInteresse.VISITA_AGENDADA
		) {
			this.estadoAtual = EstadoInteresse.UNIDADE_ESCOLHIDA
			return
		}
		throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
			de: this.estadoAtual,
			motivo: 'não há próxima etapa no atendimento',
		})
	}

	/**
	 * O cliente escolheu a unidade: de qualquer etapa viva anterior, direto para
	 * `UNIDADE_ESCOLHIDA`. Contato e visita são opcionais e não se registram se não aconteceram.
	 * Já na unidade escolhida, não muda nada.
	 */
	escolherUnidade(): void {
		if (!this.estaVivo) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
				de: this.estadoAtual,
				para: EstadoInteresse.UNIDADE_ESCOLHIDA,
			})
		}
		this.estadoAtual = EstadoInteresse.UNIDADE_ESCOLHIDA
	}

	/** O desfecho de quem não levou a unidade. Vale de qualquer etapa viva. */
	encerrar(): void {
		this.terminar(EstadoInteresse.NAO_SELECIONADO)
	}

	/**
	 * Chamado só por `IniciarNegociacao`, e só a partir de `UNIDADE_ESCOLHIDA`: converter
	 * antes de o cliente escolher tiraria a unidade do estoque por um interesse que ninguém
	 * confirmou.
	 */
	converter(): void {
		if (this.estadoAtual !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
				de: this.estadoAtual,
				para: EstadoInteresse.CONVERTIDO,
			})
		}
		this.terminar(EstadoInteresse.CONVERTIDO)
	}

	private terminar(destino: EstadoInteresse): void {
		if (!this.estaVivo) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
				de: this.estadoAtual,
				para: destino,
			})
		}
		this.estadoAtual = destino
		this.encerrado = new Date()
	}
}
