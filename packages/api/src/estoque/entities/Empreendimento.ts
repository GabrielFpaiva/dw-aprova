import type { DomainErrors } from '@estoque/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface Endereco {
	logradouro: string
	numero: string
	bairro: string
	cidade: string
	uf: string
	cep: string
}

export interface EmpreendimentoProps {
	id: string
	nome: string
	endereco: Endereco
	descricao: string
	caracteristicas: string[]
	galeria: string[]
	publicado: boolean
}

export type NovoEmpreendimento = Omit<EmpreendimentoProps, 'id' | 'publicado'>

function validarEndereco(endereco: Endereco): void {
	if (!endereco.uf || endereco.uf.length !== 2 || !/^\d{5}-?\d{3}$/.test(endereco.cep)) {
		throw new BaseError<DomainErrors>('EMPREENDIMENTO_CORROMPIDO', { motivo: 'endereço inválido', endereco })
	}
}

function validarNome(nome: string): void {
	if (!nome.trim()) {
		throw new BaseError<DomainErrors>('EMPREENDIMENTO_CORROMPIDO', { motivo: 'nome vazio' })
	}
}

export class Empreendimento extends AggregateRoot {
	private constructor(
		id: Id,
		readonly nome: string,
		readonly endereco: Endereco,
		readonly descricao: string,
		readonly caracteristicas: string[],
		readonly galeria: string[],
		private publicadoAtual: boolean,
	) {
		super(id)
	}

	static criar(props: NovoEmpreendimento): Empreendimento {
		validarNome(props.nome)
		validarEndereco(props.endereco)
		return new Empreendimento(
			new Id(),
			props.nome,
			{ ...props.endereco },
			props.descricao,
			[...props.caracteristicas],
			[...props.galeria],
			false,
		)
	}

	static restore(props: EmpreendimentoProps): Empreendimento {
		if (typeof props.publicado !== 'boolean' || !props.nome.trim()) {
			throw new BaseError<DomainErrors>('EMPREENDIMENTO_CORROMPIDO', {
				id: props.id,
				motivo: 'campos inválidos',
			})
		}
		validarEndereco(props.endereco)
		return new Empreendimento(
			new Id(props.id),
			props.nome,
			{ ...props.endereco },
			props.descricao,
			[...props.caracteristicas],
			[...props.galeria],
			props.publicado,
		)
	}

	get publicado(): boolean {
		return this.publicadoAtual
	}

	publicar(): void {
		this.publicadoAtual = true
	}

	ocultar(): void {
		this.publicadoAtual = false
	}
}
