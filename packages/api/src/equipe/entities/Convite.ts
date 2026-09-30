import { createHash, randomBytes } from 'node:crypto'
import type { DomainErrors } from '@equipe/errors'
import type { DadosDoCorretor } from '@equipe/objects'
import { Papel } from '@shared/auth'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/** Três dias: tempo de sobra para alguém abrir um e-mail de trabalho, curto para um link vazar e servir. */
export const VALIDADE_PADRAO_EM_HORAS = 72

const BYTES_DO_TOKEN = 32

/**
 * SHA-256 sem sal, e de propósito.
 *
 * Sal existe para senha, que é curta e escolhida por gente. Este token são 32 bytes
 * aleatórios — não há dicionário nem tabela para pré-computar. O que o hash entrega aqui é
 * que vazar a tabela `convite` não entrega convite nenhum utilizável.
 */
export function hashDeToken(token: string): string {
	return createHash('sha256').update(token).digest('hex')
}

const novoToken = (): string => randomBytes(BYTES_DO_TOKEN).toString('base64url')

const prazoDe = (validadeEmHoras: number): Date => new Date(Date.now() + validadeEmHoras * 60 * 60 * 1000)

export interface ConviteProps {
	id: string
	nome: string
	email: string
	papel: Papel
	tokenHash: string
	expiraEm: Date
	aceitoEm: Date | null
	criadoPor: string
	/** Opcional: o convite de corretor de antes da 0051 não tem, e o de outro papel nunca tem. */
	dadosDoCorretor?: DadosDoCorretor | null
}

/**
 * O convite para entrar na equipe.
 *
 * Guarda nome e papel porque são decisão de quem convidou, e precisam sobreviver até o
 * aceite — é no aceite que eles viram a linha de `usuario`. O convite de corretor guarda também
 * CRECI, WhatsApp e CPF (decisão 15 da reunião de 29/09), pelo mesmo motivo.
 */
export class Convite extends AggregateRoot {
	private constructor(
		id: Id,
		readonly nome: string,
		readonly email: string,
		readonly papel: Papel,
		private hash: string,
		private prazo: Date,
		private aceito: Date | null,
		readonly criadoPor: Id,
		readonly dadosDoCorretor: DadosDoCorretor | null,
	) {
		super(id)
	}

	/**
	 * Devolve o token em claro junto com o convite, e é a única vez que ele existe fora do
	 * navegador de quem foi convidado: o que fica guardado é o hash. Perder o token significa
	 * convidar de novo, que é o comportamento certo.
	 *
	 * O corretor só se convida com CRECI, WhatsApp e CPF. Nos outros papéis os dados não se
	 * guardam: não são pedidos, e guardá-los daria ao correspondente um CRECI que ninguém conferiu.
	 */
	static create({
		nome,
		email,
		papel,
		criadoPor,
		validadeEmHoras = VALIDADE_PADRAO_EM_HORAS,
		dadosDoCorretor = null,
	}: {
		nome: string
		email: string
		papel: Papel
		criadoPor: string
		validadeEmHoras?: number
		dadosDoCorretor?: DadosDoCorretor | null
	}): { convite: Convite; token: string } {
		const ehCorretor = papel === Papel.CORRETOR
		if (ehCorretor && !dadosDoCorretor) {
			throw new BaseError<DomainErrors>('DADOS_DO_CORRETOR_OBRIGATORIOS')
		}

		const token = novoToken()
		const expiraEm = prazoDe(validadeEmHoras)

		const convite = new Convite(
			new Id(),
			nome,
			email,
			papel,
			hashDeToken(token),
			expiraEm,
			null,
			new Id(criadoPor),
			ehCorretor ? dadosDoCorretor : null,
		)

		return { convite, token }
	}

	static restore(props: ConviteProps): Convite {
		return new Convite(
			new Id(props.id),
			props.nome,
			props.email,
			props.papel,
			props.tokenHash,
			props.expiraEm,
			props.aceitoEm,
			new Id(props.criadoPor),
			props.dadosDoCorretor ?? null,
		)
	}

	get tokenHash(): string {
		return this.hash
	}

	get expiraEm(): Date {
		return this.prazo
	}

	get aceitoEm(): Date | null {
		return this.aceito
	}

	/**
	 * O reenvio. Token e prazo novos na mesma vaga: o link antigo para de funcionar, e o
	 * convite vencido volta a valer sem o Gerente ter de apagar e convidar de novo — o índice
	 * de e-mail pendente nem deixaria. Nome, e-mail e papel ficam como quem convidou decidiu.
	 *
	 * Como na criação, o token em claro só existe no retorno.
	 */
	reemitir(validadeEmHoras: number = VALIDADE_PADRAO_EM_HORAS): string {
		if (this.aceito) {
			throw new BaseError<DomainErrors>('CONVITE_JA_UTILIZADO')
		}

		const token = novoToken()
		this.hash = hashDeToken(token)
		this.prazo = prazoDe(validadeEmHoras)
		return token
	}

	/**
	 * Usado é verificado antes de vencido. Os dois erros existem porque a tela orienta
	 * diferente em cada um, e para quem já criou a senha a orientação útil é "faça login" —
	 * mandar pedir outro convite faria a pessoa pedir o que ela já usou.
	 */
	aceitar(agora: Date = new Date()): void {
		if (this.aceito) {
			throw new BaseError<DomainErrors>('CONVITE_JA_UTILIZADO')
		}

		if (this.prazo.getTime() <= agora.getTime()) {
			throw new BaseError<DomainErrors>('CONVITE_EXPIRADO')
		}

		this.aceito = agora
	}
}
