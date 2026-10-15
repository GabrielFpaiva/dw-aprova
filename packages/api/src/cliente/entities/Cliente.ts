import type { EstadoCivil } from '@cliente/enums'
import type { DomainErrors } from '@cliente/errors'
import { RendaDeclarada, type RendaProps } from '@cliente/objects'
import { AggregateRoot } from '@shared/entities'
import { CPF, Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/** `APP`: o CPF digitado no app. `HUB`: o cadastro manual da A14, que não tem jornada. */
export type OrigemCliente = 'APP' | 'HUB'

/** O que o titular pode pedir para corrigir (P.O., 5.1). CPF não entra: é a identidade no sistema. */
export type CampoDoCadastro = 'nome' | 'email' | 'telefone' | 'endereco'

export interface ClienteProps {
	id: string
	cpf: string
	nome: string | null
	email: string | null
	telefone: string | null
	/** Opcional na restauração: nenhum fluxo coleta endereço, só a correção a pedido do titular. */
	endereco?: string | null
	corretorId: string | null
	/** Opcional na restauração: quem não diz é cliente do app, como todo cliente de antes da A14. */
	origem?: OrigemCliente
	/** Opcional na restauração: quem não diz não declarou renda. */
	renda?: RendaProps | null
	/** Opcional na restauração: quem não diz não declarou (todo cliente de antes da task 57). */
	estadoCivil?: EstadoCivil | null
	/** Opcional na restauração: quem não diz não respondeu (todo cliente de antes da task 84). */
	primeiroImovel?: boolean | null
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
		private enderecoAtual: string | null,
		private rendaAtual: RendaDeclarada | null,
		private estadoCivilAtual: EstadoCivil | null,
		private primeiroImovelAtual: boolean | null,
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
			null,
			null,
			null,
			null,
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
			props.endereco ?? null,
			props.renda ? RendaDeclarada.criar(props.renda) : null,
			props.estadoCivil ?? null,
			props.primeiroImovel ?? null,
		)
	}

	props(): ClienteProps {
		return {
			id: this.id.value,
			cpf: this.cpf.value,
			nome: this.nomeAtual,
			email: this.emailAtual,
			telefone: this.telefoneAtual,
			endereco: this.enderecoAtual,
			corretorId: this.corretorAtual?.value ?? null,
			origem: this.origem,
			renda: this.rendaAtual?.props() ?? null,
			estadoCivil: this.estadoCivilAtual,
			primeiroImovel: this.primeiroImovelAtual,
		}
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

	get endereco(): string | null {
		return this.enderecoAtual
	}

	get corretorId(): Id | null {
		return this.corretorAtual
	}

	get renda(): RendaDeclarada | null {
		return this.rendaAtual
	}

	/**
	 * Declara ou troca a renda (spec `2026-09-28-documentos-em-duas-levas-design.md`). Trocar é
	 * permitido: o cliente pode ter declarado errado, ou mudado de emprego. O `de` vai para a auditoria.
	 */
	declararRenda(renda: RendaDeclarada): { de: RendaProps | null; para: RendaProps } {
		const de = this.rendaAtual?.props() ?? null
		this.rendaAtual = renda
		return { de, para: renda.props() }
	}

	get estadoCivil(): EstadoCivil | null {
		return this.estadoCivilAtual
	}

	/**
	 * Declara ou troca o estado civil (task 57): no lugar da certidão, que virou opcional. Como a
	 * renda, devolve o `de` para a auditoria.
	 */
	declararEstadoCivil(estado: EstadoCivil): { de: EstadoCivil | null; para: EstadoCivil } {
		const de = this.estadoCivilAtual
		this.estadoCivilAtual = estado
		return { de, para: estado }
	}

	get primeiroImovel(): boolean | null {
		return this.primeiroImovelAtual
	}

	/**
	 * Responde "É o seu primeiro imóvel?" (task 84, reunião de 08/10). Só fica registrado e aparece nas
	 * telas: não muda documento, programa nem crédito. Como o estado civil, devolve o `de`.
	 */
	declararPrimeiroImovel(primeiro: boolean): { de: boolean | null; para: boolean } {
		const de = this.primeiroImovelAtual
		this.primeiroImovelAtual = primeiro
		return { de, para: primeiro }
	}

	/** Os dados chegam aos poucos: no documento, na confirmação de identidade, no contato. */
	informarDados({ nome, email, telefone }: { nome?: string; email?: string; telefone?: string }): void {
		if (nome !== undefined) this.nomeAtual = nome
		if (email !== undefined) this.emailAtual = email
		if (telefone !== undefined) this.telefoneAtual = telefone
	}

	/**
	 * A correção a pedido do titular (LGPD). Devolve só o que mudou de fato: o pedido registra os
	 * campos corrigidos, e um campo reenviado igual não é correção. A normalização (e-mail em
	 * minúsculas, telefone só dígitos) é da entrada do usecase, como no `CadastrarCliente`.
	 */
	corrigirDados(dados: Partial<Record<CampoDoCadastro, string>>): CampoDoCadastro[] {
		const atuais: Record<CampoDoCadastro, string | null> = {
			nome: this.nomeAtual,
			email: this.emailAtual,
			telefone: this.telefoneAtual,
			endereco: this.enderecoAtual,
		}
		const mudaram = (Object.keys(atuais) as CampoDoCadastro[]).filter(
			campo => dados[campo] !== undefined && dados[campo] !== atuais[campo],
		)
		if (mudaram.includes('nome')) this.nomeAtual = dados.nome as string
		if (mudaram.includes('email')) this.emailAtual = dados.email as string
		if (mudaram.includes('telefone')) this.telefoneAtual = dados.telefone as string
		if (mudaram.includes('endereco')) this.enderecoAtual = dados.endereco as string
		return mudaram
	}

	/** O contato pelo Hub (task 29, frente 1). Devolve só o que mudou de fato, como a correção do titular. */
	editarContato({ email, telefone }: { email?: string; telefone?: string }): ('email' | 'telefone')[] {
		return this.corrigirDados({ email, telefone }) as ('email' | 'telefone')[]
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
