import { EstadoUnidade } from '@estoque/enums'
import type { DomainErrors } from '@estoque/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/**
 * Para onde cada estado pode ir.
 *
 * `VENDIDA` sai vazia de propósito: é o fim da linha, e uma saída dali significaria duas
 * famílias com a mesma unidade. `BLOQUEADA` só conversa com `DISPONIVEL` — bloquear uma
 * unidade em negociação a esconderia do estoque sem desfazer o compromisso com o cliente,
 * então cancela-se primeiro.
 */
const TRANSICOES: Record<EstadoUnidade, EstadoUnidade[]> = {
	[EstadoUnidade.DISPONIVEL]: [EstadoUnidade.EM_NEGOCIACAO, EstadoUnidade.BLOQUEADA],
	[EstadoUnidade.EM_NEGOCIACAO]: [EstadoUnidade.RESERVADA, EstadoUnidade.DISPONIVEL],
	[EstadoUnidade.RESERVADA]: [EstadoUnidade.VENDIDA, EstadoUnidade.DISPONIVEL],
	[EstadoUnidade.VENDIDA]: [],
	[EstadoUnidade.BLOQUEADA]: [EstadoUnidade.DISPONIVEL],
}

export interface UnidadeProps {
	id: string
	empreendimentoId: string
	bloco: string
	numero: string
	andar: number
	planta: string
	quartos: number
	metragem: number
	/** Dinheiro exibido ao cliente: string decimal, para não passar por float. */
	valor: string
	estado: EstadoUnidade
	motivoBloqueio: string | null
}

export type NovaUnidade = Omit<UnidadeProps, 'id' | 'estado' | 'motivoBloqueio'>

export class Unidade extends AggregateRoot {
	private constructor(
		id: Id,
		readonly empreendimentoId: Id,
		readonly bloco: string,
		readonly numero: string,
		readonly andar: number,
		readonly planta: string,
		readonly quartos: number,
		readonly metragem: number,
		readonly valor: string,
		private estadoAtual: EstadoUnidade,
		private motivo: string | null,
	) {
		super(id)
	}

	static criar(props: NovaUnidade): Unidade {
		return new Unidade(
			new Id(),
			new Id(props.empreendimentoId),
			props.bloco,
			props.numero,
			props.andar,
			props.planta,
			props.quartos,
			props.metragem,
			props.valor,
			EstadoUnidade.DISPONIVEL,
			null,
		)
	}

	/** Ressuscita do banco revalidando o que `criar` e as transições garantem. */
	static restore(props: UnidadeProps): Unidade {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('UNIDADE_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(EstadoUnidade).includes(props.estado)) {
			corromper('estado desconhecido', props.estado)
		}

		// O motivo é escrito ao bloquear e apagado ao liberar, então os dois lados são
		// impossíveis pelos métodos — e os dois enganariam a tela de estoque.
		const bloqueada = props.estado === EstadoUnidade.BLOQUEADA
		const temMotivo = props.motivoBloqueio !== null && props.motivoBloqueio.trim() !== ''

		if (bloqueada && !temMotivo) {
			corromper('unidade bloqueada exige motivo', props.motivoBloqueio)
		}
		if (!bloqueada && props.motivoBloqueio !== null) {
			corromper(`${props.estado} não admite motivo de bloqueio`, props.motivoBloqueio)
		}

		return new Unidade(
			new Id(props.id),
			new Id(props.empreendimentoId),
			props.bloco,
			props.numero,
			props.andar,
			props.planta,
			props.quartos,
			props.metragem,
			props.valor,
			props.estado,
			props.motivoBloqueio,
		)
	}

	get estado(): EstadoUnidade {
		return this.estadoAtual
	}

	get motivoBloqueio(): string | null {
		return this.motivo
	}

	/**
	 * Tira a unidade do estoque.
	 *
	 * Quem chama é o usecase de iniciar negociação, de outra task. O que impede duas
	 * negociações ativas na mesma unidade é o índice único parcial da tabela `negociacao`,
	 * não este método: dois corretores clicando juntos chegam aqui com objetos distintos.
	 */
	entrarEmNegociacao(): void {
		this.transicionar(EstadoUnidade.EM_NEGOCIACAO)
	}

	reservar(): void {
		this.transicionar(EstadoUnidade.RESERVADA)
	}

	vender(): void {
		this.transicionar(EstadoUnidade.VENDIDA)
	}

	cancelarNegociacao(): void {
		if (this.estadoAtual !== EstadoUnidade.EM_NEGOCIACAO && this.estadoAtual !== EstadoUnidade.RESERVADA) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_UNIDADE_INVALIDA', {
				de: this.estadoAtual,
				para: EstadoUnidade.DISPONIVEL,
			})
		}
		this.transicionar(EstadoUnidade.DISPONIVEL)
	}

	bloquear(motivo: string): void {
		if (motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_DE_BLOQUEIO_OBRIGATORIO', { unidadeId: this.id.value })
		}
		this.transicionar(EstadoUnidade.BLOQUEADA)
		this.motivo = motivo
	}

	liberar(): void {
		if (this.estadoAtual !== EstadoUnidade.BLOQUEADA) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_UNIDADE_INVALIDA', {
				de: this.estadoAtual,
				para: EstadoUnidade.DISPONIVEL,
			})
		}
		this.transicionar(EstadoUnidade.DISPONIVEL)
		this.motivo = null
	}

	private transicionar(destino: EstadoUnidade): void {
		if (!TRANSICOES[this.estadoAtual].includes(destino)) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_UNIDADE_INVALIDA', {
				de: this.estadoAtual,
				para: destino,
			})
		}
		this.estadoAtual = destino
	}
}
