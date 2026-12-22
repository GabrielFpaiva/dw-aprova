import { diaNoNegocio } from '@followup/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import {
	Banco,
	EtapaProcesso as E,
	ETAPAS_ENCERRADAS_PROCESSO,
	RESULTADOS_QUE_APROVAM,
	ResultadoAnaliseCredito,
	TipoRetorno,
} from '../enums'

const BANCOS: ReadonlySet<string> = new Set(Object.values(Banco))

/** O piso da data do envio à Caixa, o mesmo da tela (`PRIMEIRO_ANO_DIGITAVEL`): ano antes disso é erro de digitação. */
const PRIMEIRO_DIA_DO_ENVIO = '2000-01-01'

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
	/**
	 * O texto livre do correspondente (task 96, reunião de 08/10), em qualquer resultado, opcional.
	 * Ausente na análise de antes da task: o `restore` lê como nulo.
	 */
	descricao?: string | null
	/** O print da análise no sistema do banco (task 96), opcional. Ausente na análise de antes da task. */
	print?: PrintDaAnalise | null
}

/** O arquivo do print: a chave no bucket de documentos e o tipo, conferido no storage antes de gravar. */
export interface PrintDaAnalise {
	chave: string
	contentType: string
}

/**
 * O tamanho da descrição da análise, aparada e em pontos de código, como o `char_length` do `CHECK`.
 * Só de espaços é nenhuma.
 */
export const DESCRICAO_DA_ANALISE = { maximo: 1000 } as const

/**
 * Os tipos que o print aceita, com a extensão da chave: imagem do celular ou do computador, ou PDF. Só
 * os que o bucket `documentos` aceita (`allowed_mime_types`, migration 0011): o WebP o bucket recusaria
 * no envio (review da #220).
 */
export const TIPOS_DO_PRINT: Readonly<Record<string, string>> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'application/pdf': 'pdf',
}

const PREFIXO_DO_PRINT = 'analise/'

/** A chave que `IniciarPrintDaAnalise` dá ao arquivo. Não tem o nome do arquivo de quem subiu. */
export const chaveDoPrintDaAnalise = (processoId: string, arquivoId: string, contentType: string) =>
	`${PREFIXO_DO_PRINT}${processoId}/${arquivoId}.${TIPOS_DO_PRINT[contentType] ?? 'bin'}`

/**
 * O tamanho da condição do crédito condicionado, depois de aparada e em pontos de código
 * (`[...texto].length`), como o `char_length` do `CHECK` e o diálogo do Hub.
 */
export const CONDICAO_DO_CREDITO = { minimo: 2, maximo: 500 } as const

const tamanho = (texto: string) => [...texto].length

/** O print é deste processo, de um tipo aceito, e a extensão da chave é a do tipo. */
function printValido(print: PrintDaAnalise, processoId: string): boolean {
	const extensao = TIPOS_DO_PRINT[print.contentType]
	return (
		extensao !== undefined &&
		ehChaveDoPrintDoProcesso(print.chave, processoId) &&
		print.chave.endsWith(`.${extensao}`)
	)
}

/** A descrição, se houver, aparada e no tamanho. */
function descricaoValida(descricao: string | null): boolean {
	return (
		descricao === null ||
		(descricao.length > 0 &&
			descricao === descricao.trim() &&
			tamanho(descricao) <= DESCRICAO_DA_ANALISE.maximo)
	)
}

/**
 * O crédito coerente em si: resultado da lista, condição só no condicionado e no tamanho; a descrição
 * e o print (task 96), quando há, válidos.
 */
function creditoValido(c: AnaliseDeCredito, processoId: string): boolean {
	if (!Object.values(ResultadoAnaliseCredito).includes(c.resultado)) return false
	if (!(c.em instanceof Date) || !Number.isFinite(c.em.getTime())) return false
	if (!descricaoValida(c.descricao ?? null)) return false
	if (c.print && !printValido(c.print, processoId)) return false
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
function creditoCabeNaEtapa(etapa: E, c: AnaliseDeCredito | null, processoId: string): boolean {
	if (c && !creditoValido(c, processoId)) return false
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

/** Um marco da etapa de assinatura (task 03): quando e quem lançou. */
export interface Marco {
	em: Date
	por: string
}

/** O formulário em branco que o correspondente libera: o arquivo, e quando e quem o liberou. */
export interface FormularioLiberado extends Marco {
	chave: string
}

/**
 * O marco 4: o formulário assinado em mãos. `chave` é o PDF assinado, quando quem registrou o subiu (o
 * corretor, desde a task 88); o correspondente registra sem arquivo, como na task 03.
 */
export interface AssinadoRecebido extends Marco {
	chave?: string | null
}

/**
 * Os quatro marcos entre a simulação e o envio à Caixa. Nulos até o registro; o processo que passou
 * por esta etapa antes da task 03 continua sem nenhum, e o envio dele não é travado (`registrarEnvio`).
 */
export interface MarcosDaAssinatura {
	/** 1. O cliente aceitou a simulação: o corretor lança. */
	aceite: Marco | null
	/** 2. O correspondente liberou o formulário e avisou o corretor. */
	formulario: FormularioLiberado | null
	/** 3. A entrevista da renda informal foi feita: o corretor lança, só em renda informal. */
	entrevista: Marco | null
	/**
	 * 4. O formulário assinado chegou em mãos. Destrava o envio à Caixa. Com o PDF quando o corretor o
	 * registra (task 88); só data e quem quando é o correspondente.
	 */
	assinadoRecebido: AssinadoRecebido | null
}

const PREFIXO_DO_FORMULARIO = 'formulario/'
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

/** A chave que `IniciarFormulario` dá ao arquivo. Não tem o nome do arquivo de quem subiu. */
export const chaveDoFormulario = (processoId: string, arquivoId: string) =>
	`${PREFIXO_DO_FORMULARIO}${processoId}/${arquivoId}.pdf`

/** A chave do print é deste processo? O banco confere de novo (`processo_caixa_print_do_processo`). */
export function ehChaveDoPrintDoProcesso(chave: string, processoId: string): boolean {
	return new RegExp(`^${PREFIXO_DO_PRINT}${processoId}/${UUID}\\.(png|jpg|pdf)$`).test(chave)
}

/** A chave é deste processo? O banco confere de novo (`processo_caixa_formulario_do_processo`). */
export function ehChaveDoFormularioDoProcesso(chave: string, processoId: string): boolean {
	return new RegExp(`^${PREFIXO_DO_FORMULARIO}${processoId}/${UUID}\\.pdf$`).test(chave)
}

/** As etapas em que algum marco pode existir: a de assinatura e as seguintes (o cancelado vem de qualquer uma). */
const ETAPAS_COM_MARCOS: ReadonlySet<E> = new Set([
	E.AGUARDANDO_ASSINATURA,
	E.DOCUMENTACAO_ENVIADA,
	E.EM_ANALISE,
	E.INCONFORME,
	E.CONFORME,
	E.CANCELADO,
])

/** Os marcos coerentes com a etapa e entre si, o mesmo dos `CHECK`s do banco. */
function marcosCabemNaEtapa(etapa: E, m: MarcosDaAssinatura): boolean {
	if (Object.values(m).every(v => v === null)) return true
	if (!ETAPAS_COM_MARCOS.has(etapa)) return false
	// Sem formulário não há o que assinar.
	return m.assinadoRecebido === null || m.formulario !== null
}

/** Cada marco chega do banco inteiro ou não chega: data válida e autor com id. */
function marcosValidos(m: MarcosDaAssinatura): boolean {
	return [m.aceite, m.formulario, m.entrevista, m.assinadoRecebido].every(
		marco =>
			marco === null || (marco.em instanceof Date && Number.isFinite(marco.em.getTime()) && !!marco.por),
	)
}

export interface ProcessoCaixaProps {
	id: string
	negociacaoId: string
	etapa: E
	protocolo: string | null
	enviadoEm: Date | null
	/** O banco do envio (task 33): nulo até ele. Ausente no processo de antes da task, que lê como nulo. */
	banco?: Banco | null
	abertoPor: string
	criadoEm: Date
	atualizadoEm: Date
	encerradoEm: Date | null
	credito: AnaliseDeCredito | null
	/** Os quatro marcos da assinatura (task 03). Ausentes no processo de antes da task. */
	aceite?: Marco | null
	formulario?: FormularioLiberado | null
	entrevista?: Marco | null
	assinadoRecebido?: AssinadoRecebido | null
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
 * Simulação nova: só antes do aceite. Depois dele o cliente assina em cima da simulação que aceitou, e
 * uma nova mudaria os números sem outro aceite. Se o banco mudar as condições na espera pela assinatura
 * (decisão 1 da supertask de 29/09), a volta é o `refazerSimulacao`, com motivo (task 87, reunião de
 * 08/10): o "Cadastrar nova simulação" sumia da C02 só depois do aceite, e agora some de vez. É onde a
 * C02 oferece `CADASTRAR_SIMULACAO` (`ACOES_DA_ETAPA`, na leitura do correspondente), e a B08 e a C04 do
 * corretor também (`etapaAceitaSimulacao`).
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

const marcosDe = (p: ProcessoCaixaProps): MarcosDaAssinatura => ({
	aceite: p.aceite ?? null,
	formulario: p.formulario ?? null,
	entrevista: p.entrevista ?? null,
	assinadoRecebido: p.assinadoRecebido ?? null,
})

/**
 * A linha do processo para o "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12): as etapas
 * em ordem, a mesma da C02 (`ETAPAS_DO_PROCESSO`). O inconforme fica entre a análise e a conformidade, e não é
 * destino: é resposta do banco. Cancelado e crédito não aprovado também não são (ver `forcarEtapa`).
 */
export const LINHA_DO_PROCESSO: readonly E[] = [
	E.DOCUMENTOS_RECEBIDOS,
	E.ANALISE_CREDITO,
	E.SIMULACAO,
	E.AGUARDANDO_ASSINATURA,
	E.DOCUMENTACAO_ENVIADA,
	E.EM_ANALISE,
	E.CONFORME,
]

/** A posição na linha; o inconforme conta entre a análise e a conformidade. */
function posicaoNaLinha(etapa: E): number {
	if (etapa === E.INCONFORME) return LINHA_DO_PROCESSO.indexOf(E.EM_ANALISE) + 0.5
	return LINHA_DO_PROCESSO.indexOf(etapa)
}

/** O que a gerente desfaz ao voltar: os marcos da assinatura e os dados do envio. */
export type DesfeitoNoProcesso = 'ACEITE' | 'FORMULARIO' | 'ENTREVISTA' | 'ASSINADO' | 'ENVIO'

/** O resultado do forçar: para onde foi, as etapas do meio e o que deixou de valer. */
export interface EtapaForcada {
	de: E
	para: E
	direcao: 'AVANCAR' | 'VOLTAR'
	/** As etapas entre a de antes e a nova, nas duas direções, na ordem da linha. */
	puladas: E[]
	desfeitos: DesfeitoNoProcesso[]
}

/**
 * As etapas do envio em diante: chegar a elas sem envio registrado grava o envio feito por fora, com a data de agora e
 * o protocolo, se ela tiver (decisão do Gabriel na revisão da #441, 22/12).
 */
export function pedeEnvio(para: E): boolean {
	return posicaoNaLinha(para) >= LINHA_DO_PROCESSO.indexOf(E.DOCUMENTACAO_ENVIADA)
}

/** O `max(200)` do protocolo, depois do trim, como no envio de sempre (`RegistrarEnvioACaixa`). */
export const PROTOCOLO_MAXIMO = 200

function protocoloConferido(protocolo: string): string {
	const p = protocolo.trim()
	if (!p || p.length > PROTOCOLO_MAXIMO) throw new BaseError('PROTOCOLO_INVALIDO')
	return p
}

/**
 * Para onde a gerente pode levar o processo agora, pela régua de `forcarEtapa`: vivo, e as etapas da linha à frente
 * e atrás. As recusas que dependem do que está gravado (a volta que apagaria a análise de crédito) vêm do
 * `forcarEtapa`, não daqui: a tela oferece e a API diz o porquê.
 */
export function destinosDoForcar(etapa: E, temEnvio = false): { avancar: E[]; voltar: E[]; pedemEnvio: E[] } {
	if (ETAPAS_ENCERRADAS_PROCESSO.has(etapa)) return { avancar: [], voltar: [], pedemEnvio: [] }
	const aqui = posicaoNaLinha(etapa)
	const avancar = LINHA_DO_PROCESSO.filter(e => posicaoNaLinha(e) > aqui)
	return {
		avancar,
		voltar: LINHA_DO_PROCESSO.filter(e => posicaoNaLinha(e) < aqui),
		// o avanço que chega ao envio sem envio registrado grava o envio por fora, com o protocolo opcional (revisão da #441)
		pedemEnvio: temEnvio ? [] : avancar.filter(pedeEnvio),
	}
}

/** O protocolo, a data e o banco do envio: as regras do `registrarEnvio` (task 40). */
function conferirEnvio(envio: { protocolo: string; enviadoEm: Date; banco: Banco }, agora: Date): void {
	const { protocolo, enviadoEm, banco } = envio
	if (!protocolo.trim() || !Number.isFinite(enviadoEm.getTime()) || !BANCOS.has(banco))
		throw new BaseError('PROCESSO_CORROMPIDO')
	// pelo dia de Fortaleza, como a C02 (task 40): o "agora" do navegador pode estar adiantado
	const dia = diaNoNegocio(enviadoEm)
	if (dia > diaNoNegocio(agora)) throw new BaseError('ENVIADO_EM_NO_FUTURO')
	if (dia < PRIMEIRO_DIA_DO_ENVIO) throw new BaseError('ENVIADO_EM_INVALIDO')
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
			banco: null,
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
			/**
			 * O envio feito por fora, que a gerente registra ao avançar (revisão da #441), tem a data e o banco e pode não ter
			 * protocolo, que se completa depois (`registrarProtocolo`). O protocolo gravado não é vazio, e o banco é um da
			 * lista (task 33). O envio sem banco é o processo de antes da task 33, que o `CHECK` do banco não deixa existir
			 * (`processo_caixa_banco_no_envio_check`) e que aqui lê como corrompido.
			 */
			(props.protocolo !== null && !props.protocolo.trim()) ||
			(props.banco != null && !BANCOS.has(props.banco)) ||
			(props.enviadoEm != null && props.banco == null) ||
			!creditoCabeNaEtapa(props.etapa, props.credito ?? null, props.id)
		)
			throw new BaseError('PROCESSO_CORROMPIDO')
		const marcos = marcosDe(props)
		if (
			!marcosValidos(marcos) ||
			!marcosCabemNaEtapa(props.etapa, marcos) ||
			(marcos.formulario && !ehChaveDoFormularioDoProcesso(marcos.formulario.chave, props.id)) ||
			(marcos.assinadoRecebido?.chave &&
				!ehChaveDoFormularioDoProcesso(marcos.assinadoRecebido.chave, props.id))
		)
			throw new BaseError('PROCESSO_CORROMPIDO')
		new Id(props.negociacaoId)
		new Id(props.abertoPor)
		if (props.credito) new Id(props.credito.por)
		// A análise de antes da task 96 não tem descrição nem print: lidos como nulos.
		const credito = props.credito
			? { ...props.credito, descricao: props.credito.descricao ?? null, print: props.credito.print ?? null }
			: null
		return new ProcessoCaixa(structuredClone({ ...props, banco: props.banco ?? null, credito, ...marcos }))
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
	/** O banco para onde a documentação foi (task 33); nulo antes do envio. */
	get banco(): Banco | null {
		return this.props.banco ?? null
	}
	get credito(): AnaliseDeCredito | null {
		return this.props.credito ? structuredClone(this.props.credito) : null
	}
	get aceitaSimulacao() {
		return etapaAceitaSimulacao(this.etapa)
	}
	/** Os quatro marcos da assinatura, copiados: nulos onde ainda não houve registro. */
	get marcos(): MarcosDaAssinatura {
		return structuredClone(marcosDe(this.props))
	}
	/** Com os quatro marcos sempre presentes: o `restore` os preenche com nulo no processo antigo. */
	toProps(): ProcessoCaixaProps & MarcosDaAssinatura {
		return structuredClone({ ...this.props, ...marcosDe(this.props) })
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
	 *
	 * `anexos` (task 96): a descrição e o print, em qualquer resultado, os dois opcionais. A descrição é
	 * aparada, e só de espaços vira nenhuma; o print já foi conferido no storage por quem chama.
	 */
	registrarAnaliseDeCredito(
		resultado: ResultadoAnaliseCredito,
		condicao: string | null,
		por: string,
		anexos: { descricao?: string | null; print?: PrintDaAnalise | null } = {},
	): void {
		if (this.etapa !== E.DOCUMENTOS_RECEBIDOS)
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa })
		const descricao = anexos.descricao?.trim() || null
		const credito: AnaliseDeCredito = {
			resultado,
			condicao: condicao === null ? null : condicao.trim(),
			em: new Date(),
			por: new Id(por).value,
			descricao,
			print: anexos.print ? { chave: anexos.print.chave, contentType: anexos.print.contentType } : null,
		}
		if (!creditoValido(credito, this.id.value))
			throw new BaseError('ANALISE_DE_CREDITO_INVALIDA', { resultado })
		this.mover(RESULTADOS_QUE_APROVAM.has(resultado) ? E.ANALISE_CREDITO : E.CREDITO_NAO_APROVADO)
		this.props.credito = { ...credito, em: this.props.atualizadoEm }
	}
	/** Uma simulação nova, antes do aceite: a primeira leva o processo à simulação, as outras o deixam lá. */
	registrarSimulacao(): void {
		if (!this.aceitaSimulacao) throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa })
		if (this.etapa === E.ANALISE_CREDITO) this.avancar(E.SIMULACAO)
		else this.atualizar()
	}
	/**
	 * O "Refazer simulação" (task 87, reunião de 08/10): na espera pela assinatura, o banco mudou as
	 * condições depois do aceite (decisão 1 da supertask, 29/09). O processo volta a `SIMULACAO` e o
	 * aceite, o formulário e os demais marcos se perdem, porque valiam para os números antigos; a
	 * simulação nova entra depois, pelo caminho de sempre, e pede outro aceite. O motivo é obrigatório e
	 * só a auditoria o guarda (como a troca de unidade). Sem `TRANSICOES`, como o `cancelar`: a volta não é
	 * passo do fluxo, é a correção dele. Depois do envio ao banco não há volta.
	 */
	refazerSimulacao(): void {
		if (this.etapa !== E.AGUARDANDO_ASSINATURA)
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa, para: E.SIMULACAO })
		this.props.etapa = E.SIMULACAO
		this.props.aceite = null
		this.props.formulario = null
		this.props.entrevista = null
		this.props.assinadoRecebido = null
		this.atualizar()
	}
	/**
	 * O envio à Caixa só sai com o formulário assinado em mãos (marco 4). O processo que já estava na
	 * etapa antes da task 03 não tem aceite gravado, e então não fica preso por um marco que nunca
	 * existiu para ele.
	 */
	registrarEnvio(protocolo: string, enviadoEm: Date, banco: Banco, agora: Date = new Date()): void {
		conferirEnvio({ protocolo, enviadoEm, banco }, agora)
		if (this.etapa === E.AGUARDANDO_ASSINATURA && this.props.aceite && !this.props.assinadoRecebido)
			throw new BaseError('ASSINADO_NAO_RECEBIDO')
		this.avancar(E.DOCUMENTACAO_ENVIADA)
		this.gravarEnvio({ protocolo, enviadoEm, banco })
	}
	private gravarEnvio(envio: { protocolo: string; enviadoEm: Date; banco: Banco }): void {
		this.props.protocolo = envio.protocolo.trim()
		this.props.enviadoEm = new Date(envio.enviadoEm)
		this.props.banco = envio.banco
	}
	/** O protocolo do envio; nulo antes dele e no envio feito por fora sem protocolo (revisão da #441). */
	get protocolo(): string | null {
		return this.props.protocolo
	}
	/** O processo tem o envio registrado (a data): o avanço da gerente não grava outro. */
	get temEnvio(): boolean {
		return this.props.enviadoEm != null
	}
	/**
	 * O envio sem protocolo: o feito por fora pela gerente, que se completa depois (`registrarProtocolo`). Vale também na
	 * conformidade, aonde o contrato forçado leva o processo direto; o cancelado e o crédito não aprovado, não.
	 */
	get faltaProtocolo(): boolean {
		return this.aceitaProtocolo && this.props.enviadoEm != null && this.props.protocolo == null
	}
	private get aceitaProtocolo(): boolean {
		return this.estaVivo || this.etapa === E.CONFORME
	}
	/**
	 * Completa o protocolo do envio feito por fora (revisão da #441): com envio e sem protocolo, no processo vivo ou na
	 * conformidade. O protocolo gravado não se reescreve por aqui.
	 */
	registrarProtocolo(protocolo: string): void {
		if (!this.aceitaProtocolo) throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa })
		if (this.props.enviadoEm == null) throw new BaseError('PROCESSO_SEM_ENVIO')
		if (this.props.protocolo != null) throw new BaseError('MARCO_JA_REGISTRADO', { marco: 'PROTOCOLO' })
		this.props.protocolo = protocoloConferido(protocolo)
		this.atualizar()
	}
	/** O corretor mostrou a simulação e o cliente aceitou (marco 1): começa a espera pelo papel assinado. */
	registrarAceite(por: string): void {
		this.avancar(E.AGUARDANDO_ASSINATURA)
		this.props.aceite = { em: this.props.atualizadoEm, por: new Id(por).value }
	}
	private exigirAssinatura(): void {
		if (this.etapa !== E.AGUARDANDO_ASSINATURA)
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa })
	}
	/**
	 * O marco 2: o correspondente liberou o formulário. A ordem com o aceite é a da etapa, e não uma
	 * convenção: só se chega a `AGUARDANDO_ASSINATURA` pelo aceite do corretor. Refeito até o assinado
	 * chegar (o arquivo errado se troca), depois disso o formulário é o que foi assinado.
	 */
	liberarFormulario(chave: string, por: string): void {
		this.exigirAssinatura()
		if (this.props.assinadoRecebido) throw new BaseError('MARCO_JA_REGISTRADO', { marco: 'FORMULARIO' })
		if (!ehChaveDoFormularioDoProcesso(chave, this.id.value))
			throw new BaseError('FORMULARIO_INVALIDO', { processoId: this.id.value })
		this.atualizar()
		this.props.formulario = { chave, em: this.props.atualizadoEm, por: new Id(por).value }
	}
	/**
	 * O marco 3: a entrevista da renda informal foi feita. É uma marca, e não um agendamento: o Hub
	 * não faz nada (Gabriel, 23/09). `rendaInformal` vem do cliente, que a entidade não conhece.
	 */
	registrarEntrevista(por: string, rendaInformal: boolean): void {
		this.exigirAssinatura()
		if (!rendaInformal) throw new BaseError('ENTREVISTA_SO_RENDA_INFORMAL')
		if (this.props.entrevista) throw new BaseError('MARCO_JA_REGISTRADO', { marco: 'ENTREVISTA' })
		this.atualizar()
		this.props.entrevista = { em: this.props.atualizadoEm, por: new Id(por).value }
	}
	/**
	 * O marco 4: o formulário assinado chegou em mãos. O correspondente só registra (task 03); o corretor
	 * registra subindo o PDF assinado (`chave`, task 88). Quem registra primeiro fecha o marco. O PDF é um
	 * arquivo novo deste processo: nem o de outro, nem o formulário em branco que o correspondente liberou.
	 */
	registrarAssinadoRecebido(por: string, chave: string | null = null): void {
		this.exigirAssinatura()
		if (this.props.assinadoRecebido)
			throw new BaseError('MARCO_JA_REGISTRADO', { marco: 'ASSINADO_RECEBIDO' })
		if (!this.props.formulario) throw new BaseError('FORMULARIO_NAO_LIBERADO')
		if (
			chave !== null &&
			(!ehChaveDoFormularioDoProcesso(chave, this.id.value) || chave === this.props.formulario.chave)
		)
			throw new BaseError('FORMULARIO_INVALIDO', { processoId: this.id.value, motivo: 'assinado' })
		this.atualizar()
		this.props.assinadoRecebido = { em: this.props.atualizadoEm, por: new Id(por).value, chave }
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
	 * O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12): leva o processo a qualquer etapa
	 * da linha, à frente ou atrás, fora de `TRANSICOES`, como o `cancelar` e o `refazerSimulacao`. Quem chama grava o
	 * motivo na auditoria (`forcar_etapa`).
	 *
	 * Ao avançar, o que o banco cobra das etapas puladas é preenchido com a hora e o id dela (`por`): a análise de
	 * crédito, quando o destino é a própria análise (o resultado vem de `resultadoDoCredito`, só os que aprovam), e o
	 * aceite, ao passar pela assinatura. O formulário, a entrevista e o assinado ficam nulos: pedem arquivo ou só
	 * cabem em renda informal, e o processo de antes da task 03 já vive sem eles. Chegar ao envio ou além sem envio
	 * registrado grava o envio feito por fora com a data de agora e o banco `CAIXA`, sem perguntar nada à gerente, e o
	 * `protocolo` se ela informar (decisões do Gabriel nas revisões da #441, 22/12). O banco vai sempre: a resposta de
	 * "com quem compartilhamos" da LGPD (`bancosDoTitular`) lê os bancos dos envios, e um envio sem banco sumia dela.
	 *
	 * Ao voltar, deixa de valer o que é das etapas desfeitas, como no `refazerSimulacao`: antes da assinatura, os
	 * quatro marcos; antes do envio, o protocolo, a data e o banco (o evento do envio continua na auditoria, e o
	 * arquivo no bucket). A análise de crédito registrada não se desfaz: voltar aos documentos recebidos a apagaria,
	 * com a descrição e o print, e isso é recusado (`VOLTA_APAGARIA_ANALISE_DE_CREDITO`).
	 *
	 * Estados encerrados ficam como estão: a conformidade abriu o financeiro, o cancelado veio da negociação e o
	 * crédito não aprovado é resposta do banco. Também não são destino.
	 */
	forcarEtapa(
		para: E,
		por: string,
		opcoes: {
			resultadoDoCredito?: ResultadoAnaliseCredito | null
			correcoesAbertas?: readonly string[]
			/** O protocolo do envio feito por fora, opcional: só vale ao chegar ao envio ou além sem envio (`pedeEnvio`). */
			protocolo?: string | null
		} = {},
	): EtapaForcada {
		const de = this.etapa
		if (!this.estaVivo) throw new BaseError('FORCAR_DE_ETAPA_ENCERRADA', { de })
		if (!LINHA_DO_PROCESSO.includes(para) || para === de)
			throw new BaseError('ETAPA_DE_DESTINO_INVALIDA', { de, para })
		const resultado = opcoes.resultadoDoCredito ?? null
		if (resultado !== null && !RESULTADOS_QUE_APROVAM.has(resultado))
			throw new BaseError('ANALISE_DE_CREDITO_INVALIDA', { resultado })
		const autor = new Id(por).value
		const daqui = posicaoNaLinha(de)
		const ali = posicaoNaLinha(para)
		const direcao = ali > daqui ? 'AVANCAR' : 'VOLTAR'
		const [menor, maior] = direcao === 'AVANCAR' ? [daqui, ali] : [ali, daqui]
		const puladas = LINHA_DO_PROCESSO.filter(e => posicaoNaLinha(e) > menor && posicaoNaLinha(e) < maior)
		const desfeitos: DesfeitoNoProcesso[] = []
		const indice = (e: E) => LINHA_DO_PROCESSO.indexOf(e)

		if (direcao === 'VOLTAR' && para === E.DOCUMENTOS_RECEBIDOS && this.props.credito)
			throw new BaseError('VOLTA_APAGARIA_ANALISE_DE_CREDITO', { de, para })
		if (para === E.ANALISE_CREDITO && !this.props.credito && resultado === null)
			throw new BaseError('CREDITO_OBRIGATORIO', { para })
		/**
		 * Com correção aberta com o corretor, a etapa não muda por aqui, para nenhum lado (revisão da #441): sair de "Não
		 * está em conformidade" a escondia da C02 e da B08, e a conformidade seguia recusada com `CORRECAO_EM_ABERTO`. A
		 * gerente marca a correção como feita (`ResolverPendencia`, que ela faz no lugar do corretor) e então muda.
		 */
		if ((opcoes.correcoesAbertas?.length ?? 0) > 0)
			throw new BaseError('CORRECAO_EM_ABERTO', { retornos: [...(opcoes.correcoesAbertas ?? [])] })
		const gravaEnvio = direcao === 'AVANCAR' && pedeEnvio(para) && !this.temEnvio
		const protocolo = gravaEnvio && opcoes.protocolo ? protocoloConferido(opcoes.protocolo) : null

		this.props.etapa = para
		this.atualizar()
		const agora = this.props.atualizadoEm

		if (direcao === 'AVANCAR') {
			// o resultado informado vale só sobre crédito nenhum: a análise registrada não se reescreve por aqui
			if (resultado !== null && !this.props.credito)
				this.props.credito = {
					resultado,
					condicao: null,
					em: agora,
					por: autor,
					descricao: null,
					print: null,
				}
			if (indice(para) >= indice(E.AGUARDANDO_ASSINATURA) && !this.props.aceite)
				this.props.aceite = { em: agora, por: autor }
			if (gravaEnvio) {
				this.props.enviadoEm = agora
				this.props.protocolo = protocolo
				this.props.banco = Banco.CAIXA
			}
		} else {
			if (indice(para) < indice(E.AGUARDANDO_ASSINATURA)) {
				const marcos = marcosDe(this.props)
				if (marcos.aceite) desfeitos.push('ACEITE')
				if (marcos.formulario) desfeitos.push('FORMULARIO')
				if (marcos.entrevista) desfeitos.push('ENTREVISTA')
				if (marcos.assinadoRecebido) desfeitos.push('ASSINADO')
				this.props.aceite = null
				this.props.formulario = null
				this.props.entrevista = null
				this.props.assinadoRecebido = null
			}
			if (indice(para) < indice(E.DOCUMENTACAO_ENVIADA) && (this.props.enviadoEm || this.props.protocolo)) {
				desfeitos.push('ENVIO')
				this.props.protocolo = null
				this.props.enviadoEm = null
				this.props.banco = null
			}
			// voltar à análise sem crédito gravado (o processo que a gerente fez pular a análise) pede o resultado
			if (para === E.ANALISE_CREDITO && !this.props.credito && resultado !== null)
				this.props.credito = {
					resultado,
					condicao: null,
					em: agora,
					por: autor,
					descricao: null,
					print: null,
				}
		}
		if (!this.estaVivo) this.props.encerradoEm = agora
		return { de, para, direcao, puladas, desfeitos }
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
