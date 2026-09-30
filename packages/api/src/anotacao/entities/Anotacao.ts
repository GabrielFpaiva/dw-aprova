import type { DomainErrors } from '@anotacao/errors'
import { Papel } from '@shared/auth/Papel'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/**
 * O tamanho do texto, contado depois de aparar e juntar os espaços. É o mesmo no `CHECK` da tabela,
 * no schema do `AnotarEtapa` e no diálogo do Hub (`lib/hub/anotacao.ts`, que tem um teste lendo este
 * arquivo): a tela que aceita mais do que a API manda o que já se sabe que vai falhar.
 */
export const TEXTO_DA_ANOTACAO = { minimo: 2, maximo: 140 } as const

/** Quem escreve na linha do tempo (decisão 9 da supertask de 29/09). O Gerente lê. */
export const PAPEIS_QUE_ANOTAM = [Papel.CORRETOR, Papel.CORRESPONDENTE] as const
export type PapelQueAnota = (typeof PAPEIS_QUE_ANOTAM)[number]

export interface AnotacaoProps {
	id: string
	negociacaoId: string
	texto: string
	autorId: string
	autorPapel: string
	em: Date
}

export interface NovaAnotacao {
	negociacaoId: string
	texto: string
	autorId: string
	autorPapel: Papel
}

/** Uma linha: pontas aparadas e toda sequência de espaço ou quebra de linha vira um espaço. */
export const normalizarTexto = (texto: string): string => texto.replace(/\s+/g, ' ').trim()

/**
 * Quantos caracteres o texto tem, em pontos de código: é como o zod (`min`/`max`) e o `char_length`
 * do `CHECK` contam. O `length` do JS conta unidades UTF-16, e um emoji valeria 2 (review da #179).
 */
export const caracteres = (texto: string): number => [...texto].length

const tamanhoValido = (texto: string) =>
	caracteres(texto) >= TEXTO_DA_ANOTACAO.minimo && caracteres(texto) <= TEXTO_DA_ANOTACAO.maximo

const anota = (papel: string): papel is PapelQueAnota =>
	(PAPEIS_QUE_ANOTAM as readonly string[]).includes(papel)

/**
 * Uma "etapa personalizada" (decisão 9): uma anotação na linha do tempo da negociação, com texto
 * curto, autor e hora. Não é etapa de verdade: não muda, não pula nem conclui a etapa oficial, e a
 * negociação não sabe que ela existe. Nasce e não muda mais — não há edição nem exclusão; o que foi
 * escrito errado se corrige com outra anotação, como numa ata.
 *
 * O papel do autor é copiado no nascimento: o papel da pessoa muda (`EditarPermissoes`) e a linha do
 * tempo diz quem escreveu como o quê naquele dia.
 */
export class Anotacao extends AggregateRoot {
	private constructor(
		id: Id,
		readonly negociacaoId: Id,
		readonly texto: string,
		readonly autorId: Id,
		readonly autorPapel: PapelQueAnota,
		readonly em: Date,
	) {
		super(id)
	}

	static criar(props: NovaAnotacao, agora: Date = new Date()): Anotacao {
		const texto = normalizarTexto(props.texto)
		if (!tamanhoValido(texto)) {
			throw new BaseError<DomainErrors>('ANOTACAO_INVALIDA', {
				motivo: `o texto tem de ${TEXTO_DA_ANOTACAO.minimo} a ${TEXTO_DA_ANOTACAO.maximo} caracteres`,
				tamanho: caracteres(texto),
			})
		}
		if (!anota(props.autorPapel)) {
			throw new BaseError<DomainErrors>('ANOTACAO_INVALIDA', {
				motivo: 'só corretor e correspondente anotam',
				papel: props.autorPapel,
			})
		}
		return new Anotacao(
			new Id(),
			new Id(props.negociacaoId),
			texto,
			new Id(props.autorId),
			props.autorPapel,
			agora,
		)
	}

	/** Ressuscita do banco revalidando o que `criar` garante. */
	static restore(props: AnotacaoProps): Anotacao {
		const corromper = (motivo: string): never => {
			throw new BaseError<DomainErrors>('ANOTACAO_CORROMPIDA', { id: props.id, motivo })
		}
		if (normalizarTexto(props.texto) !== props.texto || !tamanhoValido(props.texto)) {
			corromper('texto fora da regra')
		}
		if (!anota(props.autorPapel)) corromper('papel que não anota')

		return new Anotacao(
			new Id(props.id),
			new Id(props.negociacaoId),
			props.texto,
			new Id(props.autorId),
			props.autorPapel as PapelQueAnota,
			props.em,
		)
	}
}
