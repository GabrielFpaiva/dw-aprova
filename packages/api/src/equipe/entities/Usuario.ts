import type { DomainErrors } from '@equipe/errors'
import { CodigoCorretor, DadosDoCorretor } from '@equipe/objects'
import { PAPEIS_INTERNOS, Papel } from '@shared/auth'
import { AggregateRoot } from '@shared/entities'
import { Id, TelefoneSchema } from '@shared/objects'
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
	/**
	 * Com DDD, só dígitos (task 92). De todo papel: o do corretor é o mesmo dos dados dele. Nulo para
	 * quem entrou antes e ainda não informou no perfil.
	 */
	whatsapp?: string | null
}

/** O WhatsApp só com dígitos e DDD, ou `WHATSAPP_INVALIDO`. */
function whatsappValido(numero: string): string {
	const lido = TelefoneSchema.safeParse(numero)
	if (!lido.success) throw new BaseError<DomainErrors>('WHATSAPP_INVALIDO')
	return lido.data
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
		private dados: DadosDoCorretor | null,
		private whatsappAtual: string | null,
	) {
		super(id)
	}

	/**
	 * O código sai aqui, uma vez, e só para quem entra como corretor. Quem vira corretor
	 * depois não ganha código: emitir mais tarde daria um link novo a alguém cujos leads já
	 * chegam por outro caminho, e o campo existe para o link, não para o cargo.
	 *
	 * Os dados do corretor vêm do convite (`AceitarConvite`), que é quem os exige. O WhatsApp é de
	 * todo papel (task 92): o do corretor vem dos dados dele quando não vem à parte.
	 */
	static create({
		id,
		nome,
		email,
		papel,
		dadosDoCorretor = null,
		whatsapp = null,
	}: {
		id: string
		nome: string
		email: string
		papel: Papel
		dadosDoCorretor?: DadosDoCorretor | null
		whatsapp?: string | null
	}): Usuario {
		const doCorretor = papel === Papel.CORRETOR ? dadosDoCorretor : null
		const numero = whatsapp === null ? (doCorretor?.whatsapp ?? null) : whatsappValido(whatsapp)
		// a coluna é uma só: o WhatsApp à parte (o digitado no aceite) vale também nos dados do corretor
		const dados =
			doCorretor && numero && doCorretor.whatsapp !== numero
				? new DadosDoCorretor({ creci: doCorretor.creci, whatsapp: numero, cpf: doCorretor.cpf })
				: doCorretor
		return new Usuario(
			new Id(id),
			nome,
			email,
			papel,
			papel === Papel.CORRETOR ? CodigoCorretor.gerar() : null,
			true,
			true,
			dados,
			numero,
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
			props.whatsapp ?? props.dadosDoCorretor?.whatsapp ?? null,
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

	/** CRECI, WhatsApp e CPF do corretor (task 64), ou nulo. */
	get dadosDoCorretor(): DadosDoCorretor | null {
		return this.dados
	}

	get whatsapp(): string | null {
		return this.whatsappAtual
	}

	/**
	 * O WhatsApp do perfil (task 92). No corretor, o dos dados dele acompanha: a coluna é uma só, e o
	 * `CHECK` da 0064 exige WhatsApp de quem tem CRECI. Sem "apagar": o campo não é obrigatório, mas
	 * quem informou troca, não some do contato rápido.
	 */
	definirWhatsapp(numero: string): void {
		const whatsapp = whatsappValido(numero)
		this.whatsappAtual = whatsapp
		if (this.dados) {
			this.dados = new DadosDoCorretor({ creci: this.dados.creci, whatsapp, cpf: this.dados.cpf })
		}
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
