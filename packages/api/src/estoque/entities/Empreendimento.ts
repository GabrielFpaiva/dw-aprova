import type { DomainErrors } from '@estoque/errors'
import { AggregateRoot } from '@shared/entities'
import { dinheiroNormalizado, Id } from '@shared/objects'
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
	/**
	 * O valor do prédio (task 93): dele saem a simulação, o VGV e a comissão, já que ninguém cadastra
	 * unidade. Texto decimal com duas casas, positivo. Nulo no empreendimento de antes, até o Gerente
	 * informar; opcional aqui para quem monta empreendimento sem ele.
	 */
	valor?: string | null
}

export type NovoEmpreendimento = Omit<EmpreendimentoProps, 'id' | 'publicado'>

function validarValor(valor: string | null): string | null {
	if (valor === null) return null
	const normalizado = dinheiroNormalizado(valor)
	if (!normalizado) {
		throw new BaseError<DomainErrors>('EMPREENDIMENTO_CORROMPIDO', { motivo: 'valor inválido', valor })
	}
	return normalizado
}

function validarEndereco(endereco: Endereco): void {
	if (!/^(?:[A-Za-z]{2})?$/.test(endereco.uf) || !/^(?:\d{5}-?\d{3})?$/.test(endereco.cep)) {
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
		readonly valor: string | null,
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
			validarValor(props.valor ?? null),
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
			validarValor(props.valor ?? null),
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
