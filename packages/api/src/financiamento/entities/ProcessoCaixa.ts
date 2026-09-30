import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { EtapaProcesso as E, ETAPAS_ENCERRADAS_PROCESSO, TipoRetorno } from '../enums'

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
	SIMULACAO: [E.AGUARDANDO_ASSINATURA],
	AGUARDANDO_ASSINATURA: [E.DOCUMENTACAO_ENVIADA],
	DOCUMENTACAO_ENVIADA: [E.EM_ANALISE],
	EM_ANALISE: [E.INCONFORME, E.CONFORME],
	INCONFORME: [E.EM_ANALISE, E.CONFORME],
	CONFORME: [],
	CANCELADO: [],
}

/**
 * Simulação nova só antes do aceite: é onde a C02 oferece `CADASTRAR_SIMULACAO` (`ACOES_DA_ETAPA`,
 * na leitura do correspondente), e a B08 e a C04 do corretor também (`etapaAceitaSimulacao`). Depois dele o cliente assina em cima da simulação aceita, e uma
 * nova mudaria os números sem outro aceite. Refazer depois do aceite pede voltar à simulação, uma
 * transição que não existe (decisões da supertask de 29/09, item 1).
 */
const ETAPAS_QUE_ACEITAM_SIMULACAO: ReadonlySet<string> = new Set([E.DOCUMENTOS_RECEBIDOS, E.SIMULACAO])

/**
 * A regra acima para quem só tem a etapa lida do banco: a B08 do corretor e a C04 dele oferecem
 * "Cadastrar simulação" por ela (task 66), a mesma que o `RegistrarSimulacao` cobra.
 */
export function etapaAceitaSimulacao(etapa: string): boolean {
	return ETAPAS_QUE_ACEITAM_SIMULACAO.has(etapa)
}

/** A conformidade só se registra depois do envio, com o processo em análise (ou já inconforme). */
const ETAPAS_QUE_RECEBEM_RETORNO: ReadonlySet<E> = new Set([E.EM_ANALISE, E.INCONFORME])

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
	get aceitaSimulacao() {
		return etapaAceitaSimulacao(this.etapa)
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
		if (!this.aceitaSimulacao) throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa })
		if (this.etapa === E.DOCUMENTOS_RECEBIDOS) this.avancar(E.SIMULACAO)
		else this.atualizar()
	}
	registrarEnvio(protocolo: string, enviadoEm: Date): void {
		if (!protocolo.trim() || !Number.isFinite(enviadoEm.getTime())) throw new BaseError('PROCESSO_CORROMPIDO')
		this.avancar(E.DOCUMENTACAO_ENVIADA)
		this.props.protocolo = protocolo.trim()
		this.props.enviadoEm = new Date(enviadoEm)
	}
	/** O corretor mostrou a simulação e o cliente aceitou: começa a espera pelo papel assinado. */
	registrarAceite(): void {
		this.avancar(E.AGUARDANDO_ASSINATURA)
	}

	/**
	 * Em conformidade encerra. Não está em conformidade leva a `INCONFORME`, e fica lá se chegar
	 * outra: o correspondente corrige e reenvia (`reenviar`). Se a correção vai para a fila do
	 * corretor vive no `RetornoCaixa`, não na etapa.
	 *
	 * `correcoesAbertas` são os retornos passados ao corretor que ele ainda não marcou "Corrigido".
	 * Com algum aberto, conformidade é recusada: encerraria o processo com a pendência dele viva, e a
	 * B08 mostraria "Corrigido" e "Registrar contrato" juntos (anexo B, item 35; Gabriel, 29/09).
	 */
	registrarRetorno(tipo: TipoRetorno, correcoesAbertas: readonly string[]): void {
		if (!ETAPAS_QUE_RECEBEM_RETORNO.has(this.etapa))
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa, tipo })
		if (tipo === TipoRetorno.CONFORMIDADE && correcoesAbertas.length > 0)
			throw new BaseError('CORRECAO_EM_ABERTO', { retornos: [...correcoesAbertas] })
		if (tipo === TipoRetorno.CONFORMIDADE) this.avancar(E.CONFORME)
		else if (this.etapa === E.EM_ANALISE) this.avancar(E.INCONFORME)
		else this.atualizar()
	}

	/** Corrigido, o correspondente reenvia: o processo volta para análise. */
	reenviar(): void {
		this.avancar(E.EM_ANALISE)
	}

	/**
	 * A negociação foi cancelada: o processo sai da fila sem desfecho bancário. Não passa por
	 * `avancar` de propósito — `TRANSICOES` é o fluxo do correspondente, e nenhuma resposta do
	 * banco leva aqui. Só `CancelarNegociacao` chama, na transação que cancela a negociação.
	 */
	cancelar(): void {
		if (!this.estaVivo)
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa, para: E.CANCELADO })
		this.props.etapa = E.CANCELADO
		this.atualizar()
		this.props.encerradoEm = this.props.atualizadoEm
	}
}
