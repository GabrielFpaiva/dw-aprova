import type { DomainErrors } from '@meta/errors'
import { Mes } from '@meta/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/**
 * Quantas vendas a meta pede. O mesmo intervalo do `CHECK` da tabela, do schema do `DefinirMeta` e
 * do diálogo do Hub (`lib/hub/desempenho.ts`, que tem um teste lendo este valor).
 */
export const QUANTIDADE_DA_META = { minimo: 1, maximo: 999 } as const

export interface MetaDeVendaProps {
	id: string
	corretorId: string
	mes: string
	quantidade: number
	definidaPor: string
	definidaEm: Date
}

export interface NovaMetaDeVenda {
	corretorId: string
	mes: Mes
	quantidade: number
	por: string
}

const quantidadeValida = (quantidade: number) =>
	Number.isInteger(quantidade) &&
	quantidade >= QUANTIDADE_DA_META.minimo &&
	quantidade <= QUANTIDADE_DA_META.maximo

/**
 * A meta de vendas de um corretor num mês (decisão 12 da supertask de 29/09, task 73): quantas
 * negociações com contrato assinado no mês o Gerente espera dele. "Venda" não mora aqui: é a
 * negociação com `contrato_assinado_em` no mês, lida na hora (`DesempenhoDosCorretores`).
 *
 * Só se define, muda ou tira a meta do mês corrente (de Fortaleza) em diante. O mês que acabou é
 * história: mudar a meta dele reescreveria a avaliação de quem já fechou o mês.
 */
export class MetaDeVenda extends AggregateRoot {
	private constructor(
		id: Id,
		readonly corretorId: Id,
		readonly mes: Mes,
		private _quantidade: number,
		private _definidaPor: Id,
		private _definidaEm: Date,
	) {
		super(id)
	}

	get quantidade(): number {
		return this._quantidade
	}

	get definidaPor(): Id {
		return this._definidaPor
	}

	get definidaEm(): Date {
		return this._definidaEm
	}

	static definir(props: NovaMetaDeVenda, agora: Date): MetaDeVenda {
		MetaDeVenda.conferir(props.mes, props.quantidade, agora)
		return new MetaDeVenda(
			new Id(),
			new Id(props.corretorId),
			props.mes,
			props.quantidade,
			new Id(props.por),
			agora,
		)
	}

	/**
	 * A nova quantidade, com quem mudou e quando. Devolve o antes e o depois, para a auditoria. A mesma
	 * quantidade é `META_SEM_MUDANCA`, como o Salvar sem mudança da G05: toda escrita deixa evento.
	 */
	alterar(quantidade: number, por: string, agora: Date): { de: number; para: number } {
		MetaDeVenda.conferir(this.mes, quantidade, agora)
		if (quantidade === this._quantidade) {
			throw new BaseError<DomainErrors>('META_SEM_MUDANCA', { mes: this.mes.texto, quantidade })
		}
		const de = this._quantidade
		this._quantidade = quantidade
		this._definidaPor = new Id(por)
		this._definidaEm = agora
		return { de, para: quantidade }
	}

	/** Tirar a meta segue a regra do mês: só de mês aberto. Quem apaga a linha é o repositório. */
	conferirRemocao(agora: Date): void {
		MetaDeVenda.conferirMes(this.mes, agora)
	}

	/** Ressuscita do banco revalidando a forma. O mês que já acabou volta normalmente: é leitura. */
	static restore(props: MetaDeVendaProps): MetaDeVenda {
		if (!Mes.ehValido(props.mes) || !quantidadeValida(props.quantidade)) {
			throw new BaseError<DomainErrors>('META_CORROMPIDA', { id: props.id })
		}
		return new MetaDeVenda(
			new Id(props.id),
			new Id(props.corretorId),
			Mes.de(props.mes),
			props.quantidade,
			new Id(props.definidaPor),
			props.definidaEm,
		)
	}

	private static conferir(mes: Mes, quantidade: number, agora: Date): void {
		if (!quantidadeValida(quantidade)) {
			throw new BaseError<DomainErrors>('META_INVALIDA', {
				motivo: `a meta vai de ${QUANTIDADE_DA_META.minimo} a ${QUANTIDADE_DA_META.maximo} vendas`,
				quantidade,
			})
		}
		MetaDeVenda.conferirMes(mes, agora)
	}

	private static conferirMes(mes: Mes, agora: Date): void {
		if (mes.antesDe(Mes.doInstante(agora))) {
			throw new BaseError<DomainErrors>('META_DE_MES_ENCERRADO', { mes: mes.texto })
		}
	}
}
