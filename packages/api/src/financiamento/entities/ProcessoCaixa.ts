import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import {
	EtapaProcesso as E,
	ETAPAS_ENCERRADAS_PROCESSO,
	RESULTADOS_QUE_APROVAM,
	ResultadoAnaliseCredito,
	TipoRetorno,
} from '../enums'

/**
 * A análise de crédito registrada (task 65): o resultado, a condição (só no condicionado), quando e
 * quem. Nula no processo que ainda não foi analisado e no aberto antes da task, que passou dos
 * documentos direto à simulação.
 */
export interface AnaliseDeCredito {
	resultado: ResultadoAnaliseCredito
	condicao: string | null
	em: Date
	por: string
}

/**
 * O tamanho da condição do crédito condicionado, depois de aparada e em pontos de código
 * (`[...texto].length`), como o `char_length` do `CHECK` e o diálogo do Hub.
 */
export const CONDICAO_DO_CREDITO = { minimo: 2, maximo: 500 } as const

const tamanho = (texto: string) => [...texto].length

/** O crédito coerente em si: resultado da lista, condição só no condicionado e no tamanho. */
function creditoValido(c: AnaliseDeCredito): boolean {
	if (!Object.values(ResultadoAnaliseCredito).includes(c.resultado)) return false
	if (!(c.em instanceof Date) || !Number.isFinite(c.em.getTime())) return false
	if (c.resultado !== ResultadoAnaliseCredito.CONDICIONADO) return c.condicao === null
	return (
		c.condicao !== null &&
		c.condicao === c.condicao.trim() &&
		tamanho(c.condicao) >= CONDICAO_DO_CREDITO.minimo &&
		tamanho(c.condicao) <= CONDICAO_DO_CREDITO.maximo
	)
}

/**
 * O crédito que a etapa admite, o mesmo do `CHECK` do banco: nenhum em documentos recebidos, aprovado
 * na análise de crédito, recusado ou condicionado em crédito não aprovado. Nas etapas seguintes, o
 * aprovado ou nenhum (o processo de antes da task 65).
 */
function creditoCabeNaEtapa(etapa: E, c: AnaliseDeCredito | null): boolean {
	if (c && !creditoValido(c)) return false
	const aprova = c !== null && RESULTADOS_QUE_APROVAM.has(c.resultado)
	switch (etapa) {
		case E.DOCUMENTOS_RECEBIDOS:
			return c === null
		case E.ANALISE_CREDITO:
			return aprova
		case E.CREDITO_NAO_APROVADO:
			return c !== null && !aprova
		default:
			return c === null || aprova
	}
}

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
	credito: AnaliseDeCredito | null
}
export const TRANSICOES: Record<E, readonly E[]> = {
	DOCUMENTOS_RECEBIDOS: [E.ANALISE_CREDITO, E.CREDITO_NAO_APROVADO],
	ANALISE_CREDITO: [E.SIMULACAO],
	SIMULACAO: [E.AGUARDANDO_ASSINATURA],
	AGUARDANDO_ASSINATURA: [E.DOCUMENTACAO_ENVIADA],
	DOCUMENTACAO_ENVIADA: [E.EM_ANALISE],
	EM_ANALISE: [E.INCONFORME, E.CONFORME],
	INCONFORME: [E.EM_ANALISE, E.CONFORME],
	CONFORME: [],
	CANCELADO: [],
	CREDITO_NAO_APROVADO: [],
}

/** As saídas de documentos recebidos: só `registrarAnaliseDeCredito`, que grava o resultado junto. */
const ETAPAS_DA_ANALISE: ReadonlySet<E> = new Set([E.ANALISE_CREDITO, E.CREDITO_NAO_APROVADO])

/**
 * Simulação nova só antes do aceite: é onde a C02 oferece `CADASTRAR_SIMULACAO` (`ACOES_DA_ETAPA`,
 * na leitura do correspondente), e a B08 e a C04 do corretor também (`etapaAceitaSimulacao`). Depois dele o cliente assina em cima da simulação aceita, e uma
 * nova mudaria os números sem outro aceite. Refazer depois do aceite pede voltar à simulação, uma
 * transição que não existe (decisões da supertask de 29/09, item 1).
 */
const ETAPAS_QUE_ACEITAM_SIMULACAO: ReadonlySet<string> = new Set([E.ANALISE_CREDITO, E.SIMULACAO])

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
			credito: null,
		})
	}
	static restore(props: ProcessoCaixaProps): ProcessoCaixa {
		if (
			!Object.values(E).includes(props.etapa) ||
			ETAPAS_ENCERRADAS_PROCESSO.has(props.etapa) !== (props.encerradoEm !== null) ||
			(props.enviadoEm !== null && !props.protocolo?.trim()) ||
			(props.protocolo !== null && !props.protocolo.trim()) ||
			!creditoCabeNaEtapa(props.etapa, props.credito ?? null)
		)
			throw new BaseError('PROCESSO_CORROMPIDO')
		new Id(props.negociacaoId)
		new Id(props.abertoPor)
		if (props.credito) new Id(props.credito.por)
		return new ProcessoCaixa(structuredClone({ ...props, credito: props.credito ?? null }))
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
	get credito(): AnaliseDeCredito | null {
		return this.props.credito ? structuredClone(this.props.credito) : null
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
		if (ETAPAS_DA_ANALISE.has(para))
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa, para })
		this.mover(para)
	}
	private mover(para: E): void {
		if (!TRANSICOES[this.etapa].includes(para))
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa, para })
		this.props.etapa = para
		this.atualizar()
		if (!this.estaVivo) this.props.encerradoEm = this.props.atualizadoEm
	}
	/**
	 * A análise de crédito (task 65): só com os documentos recebidos. Aprovado leva à análise de
	 * crédito, de onde a simulação segue; recusado ou condicionado encerra em `CREDITO_NAO_APROVADO`.
	 * A condição é aparada e só existe no condicionado.
	 */
	registrarAnaliseDeCredito(resultado: ResultadoAnaliseCredito, condicao: string | null, por: string): void {
		if (this.etapa !== E.DOCUMENTOS_RECEBIDOS)
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa })
		const credito: AnaliseDeCredito = {
			resultado,
			condicao: condicao === null ? null : condicao.trim(),
			em: new Date(),
			por: new Id(por).value,
		}
		if (!creditoValido(credito)) throw new BaseError('ANALISE_DE_CREDITO_INVALIDA', { resultado })
		this.mover(RESULTADOS_QUE_APROVAM.has(resultado) ? E.ANALISE_CREDITO : E.CREDITO_NAO_APROVADO)
		this.props.credito = { ...credito, em: this.props.atualizadoEm }
	}
	registrarSimulacao(): void {
		if (!this.aceitaSimulacao) throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa })
		if (this.etapa === E.ANALISE_CREDITO) this.avancar(E.SIMULACAO)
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
