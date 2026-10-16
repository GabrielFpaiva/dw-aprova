import { CanalDoCodigo } from '@identificacao/enums'
import type { DomainErrors } from '@identificacao/errors'
import { hashDe, TENTATIVAS_POR_DESAFIO, VALIDADE_DO_CODIGO_MS } from '@identificacao/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface DesafioProps {
	id: string
	cpfHash: string
	clienteId: string | null
	canal: CanalDoCodigo
	destino: string | null
	codigoHash: string | null
	tentativas: number
	envios: number
	expiraEm: Date
	verificadoEm: Date | null
	enviadoEm: Date | null
	/** A versão dos termos aceita na 03 · Consentimento (task 29, frente 3). Nula nos desafios de antes. */
	termosVersao: string | null
	termosAceitosEm: Date | null
}

/**
 * O desafio da identificação do app (task 29, frente 1). Guarda as regras do código: vale 10 minutos, aceita 5
 * tentativas e verifica uma vez só. O reenvio troca o código e renova a validade, mas não ressuscita um desafio
 * vencido ou esgotado: aí a pessoa recomeça pelo CPF.
 *
 * `clienteId` nulo é o CPF desconhecido, o único que aceita contato do chamador (`informarContato`). O conhecido
 * já nasce com o destino do cadastro, e o código nunca vai para outro lugar.
 */
export class DesafioDeIdentificacao extends AggregateRoot {
	private constructor(
		id: Id,
		readonly cpfHash: string,
		readonly clienteId: string | null,
		readonly canal: CanalDoCodigo,
		private destinoAtual: string | null,
		private codigoHash: string | null,
		private tentativas: number,
		private envios: number,
		private expiraEm: Date,
		private verificadoEm: Date | null,
		private enviadoEm: Date | null,
		private readonly termosVersao: string | null,
		private readonly termosAceitosEm: Date | null,
	) {
		super(id)
	}

	static abrir({
		cpf,
		clienteId,
		destino,
		agora,
		termosVersao,
	}: {
		cpf: string
		clienteId: string | null
		destino: string | null
		agora: Date
		termosVersao: string
	}): DesafioDeIdentificacao {
		return new DesafioDeIdentificacao(
			new Id(),
			hashDe(cpf),
			clienteId,
			CanalDoCodigo.EMAIL,
			destino,
			null,
			0,
			0,
			new Date(agora.getTime() + VALIDADE_DO_CODIGO_MS),
			null,
			null,
			termosVersao,
			agora,
		)
	}

	static restore(p: DesafioProps): DesafioDeIdentificacao {
		return new DesafioDeIdentificacao(
			new Id(p.id),
			p.cpfHash,
			p.clienteId,
			p.canal,
			p.destino,
			p.codigoHash,
			p.tentativas,
			p.envios,
			p.expiraEm,
			p.verificadoEm,
			p.enviadoEm,
			p.termosVersao,
			p.termosAceitosEm,
		)
	}

	get destino(): string | null {
		return this.destinoAtual
	}

	/** O aceite que abriu o desafio. Nulo só nos desafios de antes da frente 3. */
	get aceite(): { versao: string; em: Date } | null {
		return this.termosVersao && this.termosAceitosEm
			? { versao: this.termosVersao, em: this.termosAceitosEm }
			: null
	}

	get tentativasRestantes(): number {
		return Math.max(0, TENTATIVAS_POR_DESAFIO - this.tentativas)
	}

	/** O e-mail do CPF desconhecido. Uma vez só: trocar o destino depois do envio seria mandar o código a outro. */
	informarContato(email: string, agora: Date): void {
		this.exigirVivo(agora)
		if (this.clienteId !== null || this.destinoAtual !== null)
			throw new BaseError<DomainErrors>('DESAFIO_INVALIDO', { id: this.id.value })
		this.destinoAtual = email
	}

	/** Grava o hash do código novo. O anterior deixa de valer. */
	enviarCodigo(codigo: string, agora: Date): void {
		this.exigirVivo(agora)
		if (this.destinoAtual === null)
			throw new BaseError<DomainErrors>('DESAFIO_INVALIDO', { id: this.id.value })
		this.codigoHash = hashDe(codigo)
		this.envios += 1
		this.enviadoEm = agora
		this.expiraEm = new Date(agora.getTime() + VALIDADE_DO_CODIGO_MS)
	}

	verificar(codigo: string, agora: Date): void {
		this.exigirVivo(agora)
		if (this.codigoHash === null) throw new BaseError<DomainErrors>('DESAFIO_INVALIDO', { id: this.id.value })
		if (hashDe(codigo) !== this.codigoHash) {
			this.tentativas += 1
			throw new BaseError<DomainErrors>(
				'CODIGO_INVALIDO',
				{ id: this.id.value },
				{
					tentativasRestantes: String(this.tentativasRestantes),
				},
			)
		}
		this.verificadoEm = agora
	}

	private exigirVivo(agora: Date): void {
		if (this.verificadoEm !== null || this.tentativas >= TENTATIVAS_POR_DESAFIO || agora > this.expiraEm)
			throw new BaseError<DomainErrors>('DESAFIO_EXPIRADO', { id: this.id.value })
	}

	props(): DesafioProps {
		return {
			id: this.id.value,
			cpfHash: this.cpfHash,
			clienteId: this.clienteId,
			canal: this.canal,
			destino: this.destinoAtual,
			codigoHash: this.codigoHash,
			tentativas: this.tentativas,
			envios: this.envios,
			expiraEm: this.expiraEm,
			verificadoEm: this.verificadoEm,
			enviadoEm: this.enviadoEm,
			termosVersao: this.termosVersao,
			termosAceitosEm: this.termosAceitosEm,
		}
	}
}
