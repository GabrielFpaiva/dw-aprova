import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { EtapaProcesso as E, ETAPA_DO_RETORNO, ETAPAS_ENCERRADAS_PROCESSO, type TipoRetorno } from '../enums'

export interface ProcessoCaixaProps {
	id: string
	negociacaoId: string
	etapa: E
	protocolo: string | null
	enviadoEm: Date | null
	abertoPor: string
	criadoEm: Date
	atualizadoEm: Date
	encerradoEm: Date | null
}
export const TRANSICOES: Record<E, readonly E[]> = {
	DOCUMENTOS_RECEBIDOS: [E.SIMULACAO],
	SIMULACAO: [E.DOCUMENTACAO_ENVIADA],
	DOCUMENTACAO_ENVIADA: [E.EM_ANALISE],
	EM_ANALISE: [E.PENDENCIA, E.APROVADO, E.RECUSADO],
	PENDENCIA: [E.EM_ANALISE, E.APROVADO, E.RECUSADO],
	APROVADO: [E.CONTRATO_EMITIDO],
	CONTRATO_EMITIDO: [E.CONTRATO_ASSINADO],
	CONTRATO_ASSINADO: [],
	RECUSADO: [],
	DESISTENCIA: [],
}
export class ProcessoCaixa extends AggregateRoot {
	private constructor(private props: ProcessoCaixaProps) {
		super(new Id(props.id))
	}
	static criar(input: { negociacaoId: string; abertoPor: string }): ProcessoCaixa {
		const agora = new Date()
		return ProcessoCaixa.restore({
			...input,
			id: new Id().value,
			etapa: E.DOCUMENTOS_RECEBIDOS,
			protocolo: null,
			enviadoEm: null,
			criadoEm: agora,
			atualizadoEm: agora,
			encerradoEm: null,
		})
	}
	static restore(props: ProcessoCaixaProps): ProcessoCaixa {
		if (
			!Object.values(E).includes(props.etapa) ||
			ETAPAS_ENCERRADAS_PROCESSO.has(props.etapa) !== (props.encerradoEm !== null) ||
			(props.enviadoEm !== null && !props.protocolo?.trim()) ||
			(props.protocolo !== null && !props.protocolo.trim())
		)
			throw new BaseError('PROCESSO_CORROMPIDO')
		new Id(props.negociacaoId)
		new Id(props.abertoPor)
		return new ProcessoCaixa(structuredClone(props))
	}
	get negociacaoId() {
		return new Id(this.props.negociacaoId)
	}
	get etapa() {
		return this.props.etapa
	}
	get encerradoEm() {
		return this.props.encerradoEm
	}
	get estaVivo() {
		return !ETAPAS_ENCERRADAS_PROCESSO.has(this.etapa)
	}
	toProps(): ProcessoCaixaProps {
		return structuredClone(this.props)
	}
	atualizar(): void {
		this.props.atualizadoEm = new Date()
	}
	avancar(para: E): void {
		if (!TRANSICOES[this.etapa].includes(para))
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa, para })
		this.props.etapa = para
		this.atualizar()
		if (!this.estaVivo) this.props.encerradoEm = this.props.atualizadoEm
	}
	registrarSimulacao(): void {
		if (!this.estaVivo) throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA')
		if (this.etapa === E.DOCUMENTOS_RECEBIDOS) this.avancar(E.SIMULACAO)
		else this.atualizar()
	}
	registrarEnvio(protocolo: string, enviadoEm: Date): void {
		if (!protocolo.trim() || !Number.isFinite(enviadoEm.getTime())) throw new BaseError('PROCESSO_CORROMPIDO')
		this.avancar(E.DOCUMENTACAO_ENVIADA)
		this.props.protocolo = protocolo.trim()
		this.props.enviadoEm = new Date(enviadoEm)
	}
	registrarRetorno(tipo: TipoRetorno): void {
		// Várias exigências podem chegar no mesmo período de pendência.
		if (ETAPA_DO_RETORNO[tipo] === E.PENDENCIA && this.etapa === E.PENDENCIA) this.atualizar()
		else this.avancar(ETAPA_DO_RETORNO[tipo])
	}
	/**
	 * O cliente desistiu: o processo sai da fila da Caixa sem desfecho bancário. Não passa por
	 * `avancar` de propósito — `TRANSICOES` é o fluxo do correspondente, e nenhuma resposta do
	 * banco leva aqui. Só `CancelarNegociacao` chama, na transação que cancela a negociação.
	 */
	registrarDesistencia(): void {
		if (!this.estaVivo)
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa, para: E.DESISTENCIA })
		this.props.etapa = E.DESISTENCIA
		this.atualizar()
		this.props.encerradoEm = this.props.atualizadoEm
	}
}
