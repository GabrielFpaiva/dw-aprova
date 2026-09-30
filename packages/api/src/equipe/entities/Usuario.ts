import type { DomainErrors } from '@equipe/errors'
import { CodigoCorretor, type DadosDoCorretor } from '@equipe/objects'
import { PAPEIS_INTERNOS, Papel } from '@shared/auth'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface UsuarioProps {
	id: string
	nome: string
	email: string
	papel: Papel
	codigoCorretor: string | null
	ativo: boolean
	disponivel: boolean
	/**
	 * CRECI, WhatsApp e CPF, do convite (task 64). Opcional e nulo para o corretor de antes da 0051
	 * e para quem vira corretor pela troca de papel: a troca não pede os dados.
	 */
	dadosDoCorretor?: DadosDoCorretor | null
}

/**
 * Quem opera o Hub.
 *
 * O `id` vem de fora na criação, e não de um `new Id()`: a identidade nasce no Supabase Auth
 * e esta tabela é o que sabemos sobre ela. Gerar um uuid aqui produziria um perfil que não
 * corresponde a conta nenhuma — e a FK para `auth.users` recusaria a linha.
 */
export class Usuario extends AggregateRoot {
	private constructor(
		id: Id,
		private nomeAtual: string,
		readonly email: string,
		private papelAtual: Papel,
		private readonly codigo: CodigoCorretor | null,
		private estaAtivo: boolean,
		private estaDisponivel: boolean,
		readonly dadosDoCorretor: DadosDoCorretor | null,
	) {
		super(id)
	}

	/**
	 * O código sai aqui, uma vez, e só para quem entra como corretor. Quem vira corretor
	 * depois não ganha código: emitir mais tarde daria um link novo a alguém cujos leads já
	 * chegam por outro caminho, e o campo existe para o link, não para o cargo.
	 *
	 * Os dados do corretor vêm do convite (`AceitarConvite`), que é quem os exige.
	 */
	static create({
		id,
		nome,
		email,
		papel,
		dadosDoCorretor = null,
	}: {
		id: string
		nome: string
		email: string
		papel: Papel
		dadosDoCorretor?: DadosDoCorretor | null
	}): Usuario {
		return new Usuario(
			new Id(id),
			nome,
			email,
			papel,
			papel === Papel.CORRETOR ? CodigoCorretor.gerar() : null,
			true,
			true,
			papel === Papel.CORRETOR ? dadosDoCorretor : null,
		)
	}

	/** Revalida em vez de confiar: a API grava com a service role, e a linha pode ter vindo por fora. */
	static restore(props: UsuarioProps): Usuario {
		return new Usuario(
			new Id(props.id),
			props.nome,
			props.email,
			props.papel,
			props.codigoCorretor ? new CodigoCorretor(props.codigoCorretor) : null,
			props.ativo,
			props.disponivel,
			props.dadosDoCorretor ?? null,
		)
	}

	get nome(): string {
		return this.nomeAtual
	}

	get papel(): Papel {
		return this.papelAtual
	}

	get codigoCorretor(): CodigoCorretor | null {
		return this.codigo
	}

	get ativo(): boolean {
		return this.estaAtivo
	}

	get disponivel(): boolean {
		return this.estaDisponivel
	}

	renomear(nome: string): void {
		this.nomeAtual = nome
	}

	desativar(): void {
		this.estaAtivo = false
	}

	/**
	 * Só volta quem tem papel que o Hub reconhece. A migration 0036 deixa a conta inativa
	 * `ADMIN_IMOVEIS` como estava; reativada assim, ela ficaria "ativa" e sem conseguir entrar.
	 */
	reativar(): void {
		if (!(PAPEIS_INTERNOS as readonly Papel[]).includes(this.papelAtual)) {
			throw new BaseError<DomainErrors>('PAPEL_SEM_USO', { papel: this.papelAtual })
		}
		this.estaAtivo = true
	}

	/**
	 * O código não acompanha a troca: ver a nota em `create`. Os dados do corretor também ficam
	 * como estão, nos dois sentidos: quem sai de corretor os guarda (volta a corretor sem pedir o
	 * CRECI de novo), e quem entra não ganha nenhum (a troca não os pede). Quem lê decide pelo papel
	 * atual se os mostra: `ListarEquipe` só os lista para o corretor.
	 */
	trocarPapel(papel: Papel): void {
		this.papelAtual = papel
	}

	/**
	 * A disponibilidade é a chave do rodízio do correspondente. Em qualquer outro papel a
	 * coluna não significa nada, e aceitar o valor calado faria a tela mostrar um ajuste que
	 * não muda distribuição nenhuma.
	 */
	definirDisponibilidade(disponivel: boolean): void {
		if (this.papelAtual !== Papel.CORRESPONDENTE) {
			throw new BaseError<DomainErrors>('DISPONIBILIDADE_NAO_SE_APLICA', { papel: this.papelAtual })
		}
		this.estaDisponivel = disponivel
	}
}
