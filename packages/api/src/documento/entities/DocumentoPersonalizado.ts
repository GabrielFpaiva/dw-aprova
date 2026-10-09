import type { DomainErrors } from '@documento/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/** Os mesmos limites do `CHECK` de `documento_personalizado` no banco. */
export const MAXIMO_DO_NOME = 120
export const MAXIMO_DA_DESCRICAO = 500

export interface DocumentoPersonalizadoProps {
	id: string
	clienteId: string
	negociacaoId: string
	nome: string
	descricao: string
	criadoPor: string
	criadoEm: Date
}

export interface NovoDocumentoPersonalizado {
	clienteId: string
	negociacaoId: string
	nome: string
	descricao: string
	criadoPor: string
}

/**
 * A vaga de um documento fora da lista padrão (task 89, reunião de 08/10): o corretor, o correspondente
 * ou o Gerente a abre numa negociação com um nome e uma descrição. Sem arquivo, é um **pedido** e fica
 * pendente; o arquivo que a preenche é um `Documento` de tipo `PERSONALIZADO` que aponta para ela.
 *
 * Imutável depois de aberta: o arquivo copia o nome e a descrição, e as leituras não juntam a vaga.
 * Não conta em leva nenhuma, então o envio ao banco não espera por ela.
 */
export class DocumentoPersonalizado extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		readonly negociacaoId: Id,
		readonly nome: string,
		readonly descricao: string,
		readonly criadoPor: Id,
		readonly criadoEm: Date,
	) {
		super(id)
	}

	static criar(props: NovoDocumentoPersonalizado): DocumentoPersonalizado {
		const nome = props.nome.trim()
		const descricao = props.descricao.trim()
		if (nome === '' || nome.length > MAXIMO_DO_NOME) {
			throw new BaseError<DomainErrors>('DOCUMENTO_PERSONALIZADO_SEM_NOME', { tamanho: nome.length })
		}
		if (descricao === '' || descricao.length > MAXIMO_DA_DESCRICAO) {
			throw new BaseError<DomainErrors>('DOCUMENTO_PERSONALIZADO_SEM_DESCRICAO', {
				tamanho: descricao.length,
			})
		}
		return new DocumentoPersonalizado(
			new Id(),
			new Id(props.clienteId),
			new Id(props.negociacaoId),
			nome,
			descricao,
			new Id(props.criadoPor),
			new Date(),
		)
	}

	static restore(props: DocumentoPersonalizadoProps): DocumentoPersonalizado {
		return new DocumentoPersonalizado(
			new Id(props.id),
			new Id(props.clienteId),
			new Id(props.negociacaoId),
			props.nome,
			props.descricao,
			new Id(props.criadoPor),
			props.criadoEm,
		)
	}
}
