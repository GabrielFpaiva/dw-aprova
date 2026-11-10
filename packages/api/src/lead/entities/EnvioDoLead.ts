import { SituacaoDoEnvio } from '@lead/enums'
import type { DomainErrors } from '@lead/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/** O corretor tem 5 minutos para aceitar o lead (decisão 6 da supertask de 29/09). */
export const PRAZO_DO_ACEITE_MS = 5 * 60 * 1000

export interface EnvioDoLeadProps {
	id: string
	leadId: string
	corretorId: string
	enviadoPor: string
	enviadaEm: Date
	expiraEm: Date
	aceitaEm: Date | null
	recusadaEm: Date | null
}

/**
 * O envio de um lead a um corretor pelo Gerente (task 63). O corretor aceita ou recusa dentro do prazo;
 * sem resposta até `expiraEm`, o envio expira e o lead volta a ser do Gerente, que manda de novo.
 *
 * A expiração não é gravada: é lida do relógio de quem pergunta (`situacao(agora)`). O `agora` vem sempre
 * da aplicação — as leituras SQL recebem o mesmo instante como parâmetro, e não usam o `now()` do banco.
 */
export class EnvioDoLead extends AggregateRoot {
	private constructor(
		id: Id,
		readonly leadId: Id,
		readonly corretorId: Id,
		readonly enviadoPor: Id,
		readonly enviadaEm: Date,
		readonly expiraEm: Date,
		private aceito: Date | null,
		private recusado: Date | null,
	) {
		super(id)
	}

	static enviar({
		leadId,
		corretorId,
		enviadoPor,
		agora,
	}: {
		leadId: string
		corretorId: string
		enviadoPor: string
		agora: Date
	}): EnvioDoLead {
		return new EnvioDoLead(
			new Id(),
			new Id(leadId),
			new Id(corretorId),
			new Id(enviadoPor),
			agora,
			new Date(agora.getTime() + PRAZO_DO_ACEITE_MS),
			null,
			null,
		)
	}

	/**
	 * A gerente que envia o lead a si mesma (task 118, D-2): o lead é dela na hora, então o envio nasce aceito.
	 * O prazo segue o do envio a corretor, porque o banco pede `expira_em > enviada_em` (CHECK `prazo`).
	 */
	static assumir({
		leadId,
		gerenteId,
		agora,
	}: {
		leadId: string
		gerenteId: string
		agora: Date
	}): EnvioDoLead {
		return new EnvioDoLead(
			new Id(),
			new Id(leadId),
			new Id(gerenteId),
			new Id(gerenteId),
			agora,
			new Date(agora.getTime() + PRAZO_DO_ACEITE_MS),
			agora,
			null,
		)
	}

	static restore(props: EnvioDoLeadProps): EnvioDoLead {
		return new EnvioDoLead(
			new Id(props.id),
			new Id(props.leadId),
			new Id(props.corretorId),
			new Id(props.enviadoPor),
			props.enviadaEm,
			props.expiraEm,
			props.aceitaEm,
			props.recusadaEm,
		)
	}

	get aceitaEm(): Date | null {
		return this.aceito
	}

	get recusadaEm(): Date | null {
		return this.recusado
	}

	/** A resposta vale sobre o relógio: aceito continua aceito depois do prazo. */
	situacao(agora: Date): SituacaoDoEnvio {
		if (this.aceito) return SituacaoDoEnvio.ACEITO
		if (this.recusado) return SituacaoDoEnvio.RECUSADO
		return agora.getTime() < this.expiraEm.getTime() ? SituacaoDoEnvio.AGUARDANDO : SituacaoDoEnvio.EXPIRADO
	}

	/** O envio vivo: o que impede outro envio do mesmo lead. */
	aguardando(agora: Date): boolean {
		return this.situacao(agora) === SituacaoDoEnvio.AGUARDANDO
	}

	aceitar(agora: Date): void {
		this.garantirAguardando(agora)
		this.aceito = agora
	}

	recusar(agora: Date): void {
		this.garantirAguardando(agora)
		this.recusado = agora
	}

	/** Já respondido vem antes de expirado: a resposta é o fato, o prazo só vale sem ela. */
	private garantirAguardando(agora: Date): void {
		const situacao = this.situacao(agora)
		if (situacao === SituacaoDoEnvio.EXPIRADO) throw new BaseError<DomainErrors>('ENVIO_EXPIRADO')
		if (situacao !== SituacaoDoEnvio.AGUARDANDO) throw new BaseError<DomainErrors>('ENVIO_JA_RESPONDIDO')
	}
}
