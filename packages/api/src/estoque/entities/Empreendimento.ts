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

/**
 * O que o atendimento do Instagram informa (spec da Duda, D-17), preenchido pelo Gerente. Nulo: o
 * atendimento diz que o corretor passa a informação.
 */
export interface InformacoesDoAtendimento {
	/** A parcela mensal "a partir de", em texto decimal com duas casas. Nunca o preço total. */
	parcelaAPartirDe: string | null
	/** Texto de quem preenche: "2 ou 3 quartos". Ninguém cadastra unidade (task 93). */
	quartos: string | null
	metragem: string | null
	entrega: string | null
}

export interface EmpreendimentoProps extends Partial<InformacoesDoAtendimento> {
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

function informacoes(props: Partial<InformacoesDoAtendimento>): InformacoesDoAtendimento {
	const texto = (valor?: string | null) => valor?.trim() || null
	return {
		parcelaAPartirDe: validarValor(props.parcelaAPartirDe ?? null),
		quartos: texto(props.quartos),
		metragem: texto(props.metragem),
		entrega: texto(props.entrega),
	}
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
		readonly informacoes: InformacoesDoAtendimento,
	) {
		super(id)
	}

	get parcelaAPartirDe(): string | null {
		return this.informacoes.parcelaAPartirDe
	}

	get quartos(): string | null {
		return this.informacoes.quartos
	}

	get metragem(): string | null {
		return this.informacoes.metragem
	}

	get entrega(): string | null {
		return this.informacoes.entrega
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
			informacoes(props),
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
			informacoes(props),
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
