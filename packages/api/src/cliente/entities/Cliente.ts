import type { DomainErrors } from '@cliente/errors'
import { AggregateRoot } from '@shared/entities'
import { CPF, Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/** `APP`: o CPF digitado no app. `HUB`: o cadastro manual da A14, que não tem jornada. */
export type OrigemCliente = 'APP' | 'HUB'

export interface ClienteProps {
	id: string
	cpf: string
	nome: string | null
	email: string | null
	telefone: string | null
	corretorId: string | null
	/** Opcional na restauração: quem não diz é cliente do app, como todo cliente de antes da A14. */
	origem?: OrigemCliente
}

/**
 * A pessoa, do CPF em diante.
 *
 * Nome, e-mail e telefone nascem nulos porque o onboarding começa com o cliente digitando
 * só o CPF. Exigi-los na criação obrigaria a inventar um nome que ninguém informou.
 */
export class Cliente extends AggregateRoot {
	private constructor(
		id: Id,
		readonly cpf: CPF,
		private nomeAtual: string | null,
		private emailAtual: string | null,
		private telefoneAtual: string | null,
		private corretorAtual: Id | null,
		readonly origem: OrigemCliente,
	) {
		super(id)
	}

	static create({
		cpf,
		corretorId,
		origem = 'APP',
	}: {
		cpf: string
		corretorId?: string | null
		origem?: OrigemCliente
	}): Cliente {
		return new Cliente(
			new Id(),
			new CPF(cpf),
			null,
			null,
			null,
			corretorId ? new Id(corretorId) : null,
			origem,
		)
	}

	static restore(props: ClienteProps): Cliente {
		return new Cliente(
			new Id(props.id),
			new CPF(props.cpf),
			props.nome,
			props.email,
			props.telefone,
			props.corretorId ? new Id(props.corretorId) : null,
			props.origem ?? 'APP',
		)
	}

	get nome(): string | null {
		return this.nomeAtual
	}

	get email(): string | null {
		return this.emailAtual
	}

	get telefone(): string | null {
		return this.telefoneAtual
	}

	get corretorId(): Id | null {
		return this.corretorAtual
	}

	/** Os dados chegam aos poucos: no documento, na confirmação de identidade, no contato. */
	informarDados({ nome, email, telefone }: { nome?: string; email?: string; telefone?: string }): void {
		if (nome !== undefined) this.nomeAtual = nome
		if (email !== undefined) this.emailAtual = email
		if (telefone !== undefined) this.telefoneAtual = telefone
	}

	/**
	 * Só preenche carteira vazia. Trocar o dono é redistribuição, que é ação de
	 * administrador e não pode acontecer como efeito colateral de alguém abrir o app com
	 * um link de outro corretor.
	 */
	atribuirCorretor(corretorId: string): void {
		if (this.corretorAtual) {
			throw new BaseError<DomainErrors>('CLIENTE_JA_TEM_CORRETOR')
		}
		this.corretorAtual = new Id(corretorId)
	}
}
