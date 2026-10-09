import { PreferenciaAndar } from '@estoque/enums'
import { ESTADOS_TERMINAIS, EstadoInteresse, ORDEM } from '@interesse/enums'
import type { DomainErrors } from '@interesse/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface InteresseProps {
	id: string
	clienteId: string
	/**
	 * Do banco, sempre. Opcionais aqui para quem monta o de antes à mão (testes) e para o Mock, que guarda o
	 * de antes criado sem o empreendimento (o banco o derivaria da unidade).
	 */
	empreendimentoId?: string | null
	preferenciaAndar?: PreferenciaAndar | null
	unidadeId: string | null
	corretorId: string | null
	estado: EstadoInteresse
	observacao: string | null
	encerradoEm: Date | null
}

/**
 * O que o interesse aponta (task 93, reunião de 08/10). O novo é o empreendimento com a preferência de
 * andar: ninguém escolhe unidade. O de antes, que o site de antes ainda pede até a tela nova subir, é a
 * unidade; o empreendimento dele é o da unidade (o banco o deriva, se não vier).
 */
export type AlvoDoInteresse =
	| { empreendimentoId: string; preferenciaAndar: PreferenciaAndar; unidadeId?: undefined }
	| { unidadeId: string; empreendimentoId?: string; preferenciaAndar?: undefined }

export type NovoInteresse = AlvoDoInteresse & {
	clienteId: string
	corretorId: string | null
	observacao?: string | null
}

/**
 * O interesse do cliente num empreendimento, com a preferência de andar (task 93), do toque no app até o
 * desfecho. O de antes da task 93 aponta uma unidade, e continua apontando.
 *
 * Não toca no estoque: a unidade segue `DISPONIVEL` com N interesses em cima. Quem a
 * bloqueia é `IniciarNegociacao`, e é ele também quem chama `converter()` aqui.
 */
export class Interesse extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		/** Nulo só no de antes criado agora e ainda não gravado: o banco o deriva da unidade. */
		readonly empreendimentoId: Id | null,
		private preferencia: PreferenciaAndar | null,
		readonly unidadeId: Id | null,
		readonly corretorId: Id | null,
		private estadoAtual: EstadoInteresse,
		private observacaoAtual: string | null,
		private encerrado: Date | null,
	) {
		super(id)
	}

	static criar(props: NovoInteresse): Interesse {
		if (props.unidadeId === undefined && !Object.values(PreferenciaAndar).includes(props.preferenciaAndar)) {
			throw new BaseError<DomainErrors>('PREFERENCIA_DE_ANDAR_OBRIGATORIA', {
				preferenciaAndar: props.preferenciaAndar,
			})
		}
		return new Interesse(
			new Id(),
			new Id(props.clienteId),
			props.empreendimentoId ? new Id(props.empreendimentoId) : null,
			props.unidadeId === undefined ? props.preferenciaAndar : null,
			props.unidadeId === undefined ? null : new Id(props.unidadeId),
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
		// O sem unidade (task 93) sempre tem a preferência; o de antes, com unidade, nunca teve.
		if (props.unidadeId === null && (props.preferenciaAndar ?? null) === null) {
			corromper('sem unidade exige preferência de andar', props.preferenciaAndar)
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
			props.empreendimentoId ? new Id(props.empreendimentoId) : null,
			props.preferenciaAndar ?? null,
			props.unidadeId !== null ? new Id(props.unidadeId) : null,
			props.corretorId !== null ? new Id(props.corretorId) : null,
			props.estado,
			props.observacao,
			props.encerradoEm,
		)
	}

	/** O que o evento de auditoria e as respostas levam do alvo: o prédio, a preferência e a unidade (a de antes). */
	get alvo(): {
		empreendimentoId: string | null
		preferenciaAndar: PreferenciaAndar | null
		unidadeId: string | null
	} {
		return {
			empreendimentoId: this.empreendimentoId?.value ?? null,
			preferenciaAndar: this.preferenciaAndar,
			unidadeId: this.unidadeId?.value ?? null,
		}
	}

	get preferenciaAndar(): PreferenciaAndar | null {
		return this.preferencia
	}

	/**
	 * A preferência de andar pedida de novo no mesmo prédio (review da #223): o pedido mais novo vale. Só no
	 * interesse vivo sem unidade; o de antes aponta a unidade, e não tem preferência.
	 */
	preferir(preferencia: PreferenciaAndar): void {
		if (this.unidadeId !== null || !this.estaVivo) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
				motivo: 'só o interesse vivo sem unidade troca a preferência de andar',
			})
		}
		this.preferencia = preferencia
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
