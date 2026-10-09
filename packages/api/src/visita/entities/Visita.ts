import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { ESTADOS_TERMINAIS, EstadoVisita } from '@visita/enums'
import type { DomainErrors } from '@visita/errors'

const DURACAO_PADRAO_MINUTOS = 60
const MINUTO = 60 * 1000

export interface VisitaProps {
	id: string
	interesseId: string
	clienteId: string
	/** Do banco, sempre; opcional para quem monta a de antes à mão e para o Mock (o banco o derivaria da unidade). */
	empreendimentoId?: string | null
	/** Só a visita de antes da task 93 tem unidade. */
	unidadeId: string | null
	corretorId: string | null
	estado: EstadoVisita
	inicioEm: Date
	fimEm: Date
	local: string
	observacao: string | null
	encerradaEm: Date | null
	motivoEncerramento: string | null
}

export interface NovaVisita {
	interesseId: string
	clienteId: string
	/** Copiados do interesse (task 93): o empreendimento sempre; a unidade, só no interesse de antes. */
	empreendimentoId?: string | null
	unidadeId?: string | null
	corretorId: string | null
	inicioEm: Date
	duracaoMinutos?: number
	local: string
	observacao?: string | null
}

/**
 * A visita ao imóvel, marcada pelo corretor de dentro do atendimento do interesse.
 *
 * Não toca no estoque: a unidade segue `DISPONIVEL` e duas visitas de clientes diferentes à
 * mesma unidade convivem, como os interesses convivem. Quem bloqueia é `IniciarNegociacao`.
 *
 * Cliente, unidade e corretor são **copiados do interesse** no nascimento e não relidos: se
 * a carteira for redistribuída, o histórico de quem levou o cliente ao imóvel não se
 * reescreve para trás.
 */
export class Visita extends AggregateRoot {
	private constructor(
		id: Id,
		readonly interesseId: Id,
		readonly clienteId: Id,
		readonly empreendimentoId: Id | null,
		readonly unidadeId: Id | null,
		readonly corretorId: Id | null,
		private estadoAtual: EstadoVisita,
		private inicio: Date,
		private fim: Date,
		private localAtual: string,
		private observacaoAtual: string | null,
		private encerrada: Date | null,
		private motivo: string | null,
	) {
		super(id)
	}

	static criar(props: NovaVisita, agora: Date = new Date()): Visita {
		const duracao = props.duracaoMinutos ?? DURACAO_PADRAO_MINUTOS
		Visita.exigirFuturo(props.inicioEm, agora)
		Visita.exigirDuracao(duracao)

		return new Visita(
			new Id(),
			new Id(props.interesseId),
			new Id(props.clienteId),
			props.empreendimentoId ? new Id(props.empreendimentoId) : null,
			props.unidadeId ? new Id(props.unidadeId) : null,
			props.corretorId ? new Id(props.corretorId) : null,
			EstadoVisita.AGENDADA,
			props.inicioEm,
			new Date(props.inicioEm.getTime() + duracao * MINUTO),
			props.local,
			props.observacao ?? null,
			null,
			null,
		)
	}

	/** Ressuscita do banco revalidando o que `criar` e as transições garantem. */
	static restore(props: VisitaProps): Visita {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('VISITA_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(EstadoVisita).includes(props.estado)) {
			corromper('estado desconhecido', props.estado)
		}
		if (props.fimEm.getTime() <= props.inicioEm.getTime()) {
			corromper('fim não é depois do início', props.fimEm)
		}

		const terminal = ESTADOS_TERMINAIS.has(props.estado)
		if (terminal && props.encerradaEm === null) {
			corromper(`${props.estado} exige data de encerramento`, props.encerradaEm)
		}
		if (!terminal && props.encerradaEm !== null) {
			corromper(`${props.estado} não admite data de encerramento`, props.encerradaEm)
		}
		/** O motivo é do cancelamento. Desfecho não tem motivo: o desfecho já é o motivo. */
		if (props.estado !== EstadoVisita.CANCELADA && props.motivoEncerramento !== null) {
			corromper(`${props.estado} não admite motivo`, props.motivoEncerramento)
		}

		return new Visita(
			new Id(props.id),
			new Id(props.interesseId),
			new Id(props.clienteId),
			props.empreendimentoId ? new Id(props.empreendimentoId) : null,
			props.unidadeId !== null ? new Id(props.unidadeId) : null,
			props.corretorId !== null ? new Id(props.corretorId) : null,
			props.estado,
			props.inicioEm,
			props.fimEm,
			props.local,
			props.observacao,
			props.encerradaEm,
			props.motivoEncerramento,
		)
	}

	get estado(): EstadoVisita {
		return this.estadoAtual
	}

	get inicioEm(): Date {
		return this.inicio
	}

	get fimEm(): Date {
		return this.fim
	}

	get local(): string {
		return this.localAtual
	}

	get observacao(): string | null {
		return this.observacaoAtual
	}

	get encerradaEm(): Date | null {
		return this.encerrada
	}

	get motivoEncerramento(): string | null {
		return this.motivo
	}

	get estaViva(): boolean {
		return !ESTADOS_TERMINAIS.has(this.estadoAtual)
	}

	/**
	 * Move a visita e devolve o par de datas antigo, que é o que `visita_historico` grava.
	 * Devolver em vez de guardar mantém a raiz sem lista de eventos: quem persiste o
	 * histórico é o repositório, na mesma transação.
	 */
	reagendar(
		inicioEm: Date,
		duracaoMinutos?: number,
		agora: Date = new Date(),
	): { inicioEm: Date; fimEm: Date } {
		this.exigirViva('reagendar')
		Visita.exigirFuturo(inicioEm, agora)

		const duracao = duracaoMinutos ?? (this.fim.getTime() - this.inicio.getTime()) / MINUTO
		Visita.exigirDuracao(duracao)

		const novoFim = new Date(inicioEm.getTime() + duracao * MINUTO)

		/**
		 * Início e fim iguais aos atuais não é remarcação — é o mesmo horário de novo. Deixar
		 * passar gravaria histórico com data igual à antiga e mandaria `AVISO_ALTERACAO`
		 * dizendo ao cliente que a visita mudou quando ela não mudou. Recusar é mais honesto
		 * que sair em silêncio: a API não responderia sucesso sem o aviso ter saído de fato.
		 */
		if (inicioEm.getTime() === this.inicio.getTime() && novoFim.getTime() === this.fim.getTime()) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_VISITA_INVALIDA', {
				motivo: 'reagendar para o mesmo horário não muda nada',
				inicioEm,
			})
		}

		const anterior = { inicioEm: this.inicio, fimEm: this.fim }
		this.inicio = inicioEm
		this.fim = novoFim
		return anterior
	}

	cancelar(motivo: string, agora: Date = new Date()): void {
		this.exigirViva('cancelar')
		this.estadoAtual = EstadoVisita.CANCELADA
		this.encerrada = agora
		this.motivo = motivo
	}

	realizar(agora: Date = new Date()): void {
		this.desfecho(EstadoVisita.REALIZADA, agora)
	}

	registrarAusencia(agora: Date = new Date()): void {
		this.desfecho(EstadoVisita.NAO_COMPARECEU, agora)
	}

	/**
	 * Desfecho só depois da hora marcada. Marcar "realizada" antes de a visita começar é
	 * dado errado entrando calado — e a tela 22 conta essa história como se fosse verdade.
	 */
	private desfecho(destino: EstadoVisita, agora: Date): void {
		this.exigirViva(destino)
		if (agora.getTime() < this.inicio.getTime()) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_VISITA_INVALIDA', {
				para: destino,
				motivo: 'a visita ainda não começou',
				inicioEm: this.inicio,
			})
		}
		this.estadoAtual = destino
		this.encerrada = agora
	}

	private exigirViva(acao: string): void {
		if (!this.estaViva) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_VISITA_INVALIDA', { de: this.estadoAtual, acao })
		}
	}

	private static exigirFuturo(inicioEm: Date, agora: Date): void {
		if (inicioEm.getTime() <= agora.getTime()) {
			throw new BaseError<DomainErrors>('VISITA_NO_PASSADO', { inicioEm, agora })
		}
	}

	private static exigirDuracao(minutos: number): void {
		if (!Number.isFinite(minutos) || minutos <= 0) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_VISITA_INVALIDA', {
				motivo: 'duração precisa ser positiva',
				minutos,
			})
		}
	}
}
