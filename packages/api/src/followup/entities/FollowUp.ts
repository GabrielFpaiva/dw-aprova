import type { DomainErrors } from '@followup/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import {
	DesfechoDoContato,
	EncerramentoDoFollowUp,
	EstadoDoFollowUp as Estado,
	MotivoDoFollowUp as Motivo,
} from '../enums'
import { diaNoNegocio, INTERVALO_DO_FOLLOW_UP_DIAS, somarDias } from '../objects'

export interface FollowUpProps {
	id: string
	clienteId: string
	negociacaoId: string
	/** O processo do crédito não aprovado; nulo na desistência pela parcela. */
	processoId: string | null
	motivo: Motivo
	estado: Estado
	/** O dia (`aaaa-mm-dd`, Fortaleza) em que o corretor volta a falar com o cliente. */
	proximoContatoEm: string
	contatos: number
	ultimoContatoEm: Date | null
	/** O `proximoContatoEm` que a rotina já avisou: um aviso por data. */
	avisadoPara: string | null
	encerramento: EncerramentoDoFollowUp | null
	/** Quando nasceu: o que veio depois dele (processo, negociação) é o cliente que voltou. */
	criadoEm: Date
	atualizadoEm: Date
	encerradoEm: Date | null
}

const DIA = /^\d{4}-\d{2}-\d{2}$/
const diaExiste = (dia: string) =>
	DIA.test(dia) && new Date(`${dia}T00:00:00.000Z`).toISOString().slice(0, 10) === dia

const DO_CREDITO: readonly Motivo[] = [Motivo.CREDITO_RECUSADO, Motivo.CREDITO_CONDICIONADO]

const ENCERRAMENTO_DO_DESFECHO: Record<DesfechoDoContato, EncerramentoDoFollowUp | null> = {
	[DesfechoDoContato.PROXIMO]: null,
	[DesfechoDoContato.SEM_INTERESSE]: EncerramentoDoFollowUp.SEM_INTERESSE,
	[DesfechoDoContato.RETOMOU]: EncerramentoDoFollowUp.RETOMOU,
}

/**
 * O follow-up mensal de um cliente (decisão 13 da supertask de 29/09, task 71): nasce do crédito
 * recusado ou condicionado e da desistência pela parcela, com o próximo contato 30 dias depois; cada
 * contato registrado agenda o seguinte, a 30 dias do dia do contato, ou encerra.
 *
 * O corretor não mora aqui: é o de origem do lead, senão o responsável, senão o Gerente, calculado na
 * leitura (`DONO_DO_FOLLOW_UP`). O "retomado" (o cliente voltou a negociar) também é leitura: depende de
 * outras tabelas.
 */
export class FollowUp extends AggregateRoot {
	private constructor(private props: FollowUpProps) {
		super(new Id(props.id))
	}

	static agendar(
		input: { clienteId: string; negociacaoId: string; processoId: string | null; motivo: Motivo },
		agora: Date,
	): FollowUp {
		return FollowUp.restore({
			id: new Id().value,
			clienteId: input.clienteId,
			negociacaoId: input.negociacaoId,
			processoId: input.processoId,
			motivo: input.motivo,
			estado: Estado.ATIVO,
			proximoContatoEm: somarDias(diaNoNegocio(agora), INTERVALO_DO_FOLLOW_UP_DIAS),
			contatos: 0,
			ultimoContatoEm: null,
			avisadoPara: null,
			encerramento: null,
			criadoEm: agora,
			atualizadoEm: agora,
			encerradoEm: null,
		})
	}

	/** Revalida o que os `CHECK`s da tabela garantem. */
	static restore(props: FollowUpProps): FollowUp {
		const corromper = (motivo: string): never => {
			throw new BaseError<DomainErrors>('FOLLOW_UP_CORROMPIDO', { id: props.id, motivo })
		}
		if (!Object.values(Motivo).includes(props.motivo)) corromper('motivo desconhecido')
		if (!Object.values(Estado).includes(props.estado)) corromper('estado desconhecido')
		if (DO_CREDITO.includes(props.motivo) !== (props.processoId !== null)) {
			corromper('o processo acompanha só o follow-up do crédito')
		}
		const encerrado = props.estado === Estado.ENCERRADO
		if (encerrado !== (props.encerradoEm !== null) || encerrado !== (props.encerramento !== null)) {
			corromper('encerramento pela metade')
		}
		if (props.encerramento !== null && !Object.values(EncerramentoDoFollowUp).includes(props.encerramento)) {
			corromper('encerramento desconhecido')
		}
		if (!Number.isInteger(props.contatos) || props.contatos < 0) corromper('contagem de contatos inválida')
		if ((props.contatos === 0) !== (props.ultimoContatoEm === null)) corromper('contato sem data')
		if (!diaExiste(props.proximoContatoEm)) corromper('próximo contato em dia inexistente')
		if (props.avisadoPara !== null && !diaExiste(props.avisadoPara)) corromper('aviso em dia inexistente')
		new Id(props.clienteId)
		new Id(props.negociacaoId)
		if (props.processoId !== null) new Id(props.processoId)
		return new FollowUp(structuredClone(props))
	}

	get clienteId(): string {
		return this.props.clienteId
	}

	get motivo(): Motivo {
		return this.props.motivo
	}

	get estado(): Estado {
		return this.props.estado
	}

	get proximoContatoEm(): string {
		return this.props.proximoContatoEm
	}

	get contatos(): number {
		return this.props.contatos
	}

	get estaAtivo(): boolean {
		return this.props.estado === Estado.ATIVO
	}

	toProps(): FollowUpProps {
		return structuredClone(this.props)
	}

	/** Chegou o dia (ou passou): `hoje` é o dia do negócio. */
	vencido(hoje: string): boolean {
		return this.estaAtivo && this.props.proximoContatoEm <= hoje
	}

	/** Vencido e ainda não avisado para esta data. */
	precisaDeAviso(hoje: string): boolean {
		return this.vencido(hoje) && this.props.avisadoPara !== this.props.proximoContatoEm
	}

	marcarAvisado(): void {
		this.exigirAtivo()
		this.props.avisadoPara = this.props.proximoContatoEm
	}

	/**
	 * O corretor falou com o cliente: o próximo contato fica a 30 dias de hoje (e não da data antiga,
	 * que pode ter passado), ou o follow-up acaba.
	 */
	registrarContato(desfecho: DesfechoDoContato, agora: Date): void {
		this.exigirAtivo()
		this.props.contatos += 1
		this.props.ultimoContatoEm = agora
		this.props.atualizadoEm = agora
		const encerramento = ENCERRAMENTO_DO_DESFECHO[desfecho]
		if (encerramento) {
			this.fechar(encerramento, agora)
			return
		}
		this.props.proximoContatoEm = somarDias(diaNoNegocio(agora), INTERVALO_DO_FOLLOW_UP_DIAS)
	}

	/** Encerra sem contato: o cliente voltou a negociar e um follow-up novo toma o lugar. */
	encerrar(encerramento: EncerramentoDoFollowUp, agora: Date): void {
		this.exigirAtivo()
		this.fechar(encerramento, agora)
	}

	private fechar(encerramento: EncerramentoDoFollowUp, agora: Date): void {
		this.props.estado = Estado.ENCERRADO
		this.props.encerramento = encerramento
		this.props.encerradoEm = agora
		this.props.atualizadoEm = agora
	}

	private exigirAtivo(): void {
		if (!this.estaAtivo) {
			throw new BaseError<DomainErrors>('FOLLOW_UP_ENCERRADO', { id: this.props.id })
		}
	}
}
