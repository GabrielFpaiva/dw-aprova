import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/**
 * As sete perguntas de sim/não do fim do PDF do simulador. Cada uma é opcional sozinha (spec
 * 2026-09-28-simulacao-campos-opcionais): `null` é "sem resposta".
 */
export interface PerguntasDaSimulacao {
	fgtsTresAnos: boolean | null
	subsidioAnterior: boolean | null
	relacionamentoCaixa: boolean | null
	servidorPublico: boolean | null
	creditoSalarioOuPrevidencia: boolean | null
	maisDeUmComprador: boolean | null
	loteAlienado: boolean | null
}
export const PERGUNTAS = [
	'fgtsTresAnos',
	'subsidioAnterior',
	'relacionamentoCaixa',
	'servidorPublico',
	'creditoSalarioOuPrevidencia',
	'maisDeUmComprador',
	'loteAlienado',
] as const satisfies readonly (keyof PerguntasDaSimulacao)[]

/** O arquivo do simulador, no bucket de documentos, sob `simulacao/<processoId>/`. */
export interface PdfDaSimulacao {
	chave: string
	tipo: 'application/pdf'
	tamanhoBytes: number
}

/** O que quem simula (correspondente ou corretor) confere e salva — e o formato que o leitor do PDF devolve, parcial. */
export interface ValoresSimulacao {
	valorAvaliacao: string | null
	valorUnidade: string
	valorFinanciado: string
	entrada: string
	subsidio: string
	cotaMaximaPct: string | null
	comprometimentoRendaPct: string | null
	prazoMeses: number
	prazoMaximoMeses: number | null
	carenciaMeses: number | null
	sistemaAmortizacao: string | null
	seguradora: string | null
	tipoPagamento: string | null
	parcelaEstimada: string
	/** Como o PDF imprime ("TR + 4.0000% a.a."): junta indexador e taxa, e nada no Hub calcula com eles. */
	jurosNominais: string | null
	jurosEfetivos: string | null
	descontoJurosPct: string | null
	tipoPessoa: string | null
	tipoFinanciamento: string | null
	cidade: string | null
	itemProduto: string | null
	rendaConsiderada: string
	prazoConstrucaoMeses: number | null
	/** `aaaa-mm-dd`: quando a Caixa simulou. Não é `registradaEm`, que é quando foi lançada no Hub. */
	dataSimulacao: string | null
	perguntas: PerguntasDaSimulacao
}

/**
 * As colunas do PDF são nulas: a simulação registrada antes dele (até 24/09/2026) continua válida
 * sem elas, e desde 28/09 só o PDF é exigido a mais que o banco — pelo `criar`.
 */
export interface SimulacaoProps {
	id: string
	processoId: string
	registradaPor: string
	registradaEm: Date
	valorUnidade: string
	rendaConsiderada: string
	entrada: string
	subsidio: string
	valorFinanciado: string
	prazoMeses: number
	parcelaEstimada: string
	valorAvaliacao: string | null
	cotaMaximaPct: string | null
	comprometimentoRendaPct: string | null
	prazoMaximoMeses: number | null
	carenciaMeses: number | null
	sistemaAmortizacao: string | null
	seguradora: string | null
	tipoPagamento: string | null
	jurosNominais: string | null
	jurosEfetivos: string | null
	descontoJurosPct: string | null
	tipoPessoa: string | null
	tipoFinanciamento: string | null
	cidade: string | null
	itemProduto: string | null
	prazoConstrucaoMeses: number | null
	dataSimulacao: string | null
	perguntas: PerguntasDaSimulacao
	pdf: PdfDaSimulacao | null
}

type CamposDoPdf = Omit<
	SimulacaoProps,
	| 'id'
	| 'processoId'
	| 'registradaPor'
	| 'registradaEm'
	| 'valorUnidade'
	| 'rendaConsiderada'
	| 'entrada'
	| 'subsidio'
	| 'valorFinanciado'
	| 'prazoMeses'
	| 'parcelaEstimada'
>

const PREFIXO_DO_PDF = 'simulacao/'
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

/** A chave que `IniciarPdfDaSimulacao` dá ao arquivo. Não tem o nome do arquivo do usuário. */
export const chaveDoPdfDaSimulacao = (processoId: string, arquivoId: string) =>
	`${PREFIXO_DO_PDF}${processoId}/${arquivoId}.pdf`

/**
 * A chave é deste processo? É o que impede o PDF subido no processo do cliente A de parar na
 * simulação do cliente B. O banco confere de novo (`simulacao_pdf_do_processo`).
 */
export function ehChaveDoPdfDoProcesso(chave: string, processoId: string): boolean {
	return new RegExp(`^${PREFIXO_DO_PDF}${processoId}/${UUID}\\.pdf$`).test(chave)
}

const DINHEIRO = /^\d{1,10}(\.\d{1,2})?$/
const PERCENTUAL = /^\d{1,3}(\.\d{1,2})?$/
const DATA = /^(\d{4})-(\d{2})-(\d{2})$/
const TEXTO_MAXIMO = 120

const DINHEIROS = [
	'valorUnidade',
	'rendaConsiderada',
	'entrada',
	'subsidio',
	'valorFinanciado',
	'parcelaEstimada',
] as const
const POSITIVOS: readonly string[] = ['valorFinanciado', 'parcelaEstimada']
const PERCENTUAIS = ['cotaMaximaPct', 'comprometimentoRendaPct', 'descontoJurosPct'] as const
const TEXTOS = [
	'sistemaAmortizacao',
	'seguradora',
	'tipoPagamento',
	'jurosNominais',
	'jurosEfetivos',
	'tipoPessoa',
	'tipoFinanciamento',
	'cidade',
	'itemProduto',
] as const
/** Meses e o menor valor aceito; o teto é o prazo máximo da Caixa, 420. */
const MESES = { prazoMaximoMeses: 1, carenciaMeses: 0, prazoConstrucaoMeses: 0 } as const

/**
 * `valor` só vai no erro quando é valor da operação — nunca dado pessoal. A resposta HTTP leva
 * só o nome do `campo` (é o que a C04 precisa para marcar o campo), nunca o valor.
 */
function invalida(campo: string, valor?: unknown): never {
	throw new BaseError('SIMULACAO_INVALIDA', valor === undefined ? { campo } : { campo, valor }, { campo })
}

function dinheiro(valor: unknown, campo: string, positivo = false, expor = true): string {
	if (typeof valor !== 'string' || !DINHEIRO.test(valor) || (positivo && Number(valor) <= 0))
		invalida(campo, expor ? valor : undefined)
	return Number(valor).toFixed(2)
}

function percentual(valor: unknown, campo: string, maiorQueZero = false): string {
	if (typeof valor !== 'string' || !PERCENTUAL.test(valor)) invalida(campo)
	const n = Number(valor)
	if (n > 100 || (maiorQueZero && n <= 0)) invalida(campo)
	return n.toFixed(2)
}

function data(valor: unknown, campo: string): string {
	const m = typeof valor === 'string' ? DATA.exec(valor) : null
	if (!m) return invalida(campo)
	const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
	const d = new Date(Date.UTC(ano, mes - 1, dia))
	if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) invalida(campo)
	return valor as string
}

function texto(valor: unknown, campo: string): string {
	const aparado = typeof valor === 'string' ? valor.trim() : ''
	if (!aparado || aparado.length > TEXTO_MAXIMO) invalida(campo)
	return aparado
}

function meses(valor: unknown, campo: string, minimo: number): number {
	if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < minimo || valor > 420) invalida(campo)
	return valor
}

function perguntas(valor: PerguntasDaSimulacao | null | undefined): PerguntasDaSimulacao {
	return Object.fromEntries(
		PERGUNTAS.map(p => {
			const resposta = valor?.[p] ?? null
			if (resposta !== null && typeof resposta !== 'boolean') invalida(`perguntas.${p}`)
			return [p, resposta]
		}),
	) as unknown as PerguntasDaSimulacao
}

function pdf(valor: PdfDaSimulacao, processoId: string): PdfDaSimulacao {
	if (
		!valor ||
		!ehChaveDoPdfDoProcesso(valor.chave, processoId) ||
		valor.tipo !== 'application/pdf' ||
		!Number.isInteger(valor.tamanhoBytes) ||
		valor.tamanhoBytes <= 0
	)
		invalida('pdf')
	return { chave: valor.chave, tipo: valor.tipo, tamanhoBytes: valor.tamanhoBytes }
}

export class Simulacao {
	private constructor(private readonly props: SimulacaoProps) {}

	/** As sete perguntas sem resposta: a simulação antiga e a que ninguém respondeu. */
	static readonly SEM_PERGUNTAS: PerguntasDaSimulacao = Object.fromEntries(
		PERGUNTAS.map(p => [p, null]),
	) as unknown as PerguntasDaSimulacao

	/** Tudo o que o PDF trouxe, nulo: a forma da simulação registrada antes dele. */
	static readonly SEM_CAMPOS_DO_PDF: CamposDoPdf = {
		valorAvaliacao: null,
		cotaMaximaPct: null,
		comprometimentoRendaPct: null,
		prazoMaximoMeses: null,
		carenciaMeses: null,
		sistemaAmortizacao: null,
		seguradora: null,
		tipoPagamento: null,
		jurosNominais: null,
		jurosEfetivos: null,
		descontoJurosPct: null,
		tipoPessoa: null,
		tipoFinanciamento: null,
		cidade: null,
		itemProduto: null,
		prazoConstrucaoMeses: null,
		dataSimulacao: null,
		perguntas: Simulacao.SEM_PERGUNTAS,
		pdf: null,
	}

	/**
	 * Uma simulação nova. Exigidos só o PDF e os sete valores de base (spec
	 * 2026-09-28-simulacao-campos-opcionais); os campos do PDF e as perguntas podem vir vazios, e o que
	 * vier é validado pelo `restore`. O `pdf` é do processo — **o cliente vem do processo, nunca do PDF**.
	 */
	static criar(
		v: ValoresSimulacao & { processoId: string; registradaPor: string; pdf: PdfDaSimulacao },
	): Simulacao {
		return Simulacao.restore({
			...v,
			id: new Id().value,
			registradaEm: new Date(),
			perguntas: v.perguntas,
			// Obrigatório: toda simulação tem o arquivo original da Caixa (spec, "Em aberto" 1, opção a).
			pdf: pdf(v.pdf, v.processoId),
		})
	}

	static restore(props: SimulacaoProps): Simulacao {
		const c = structuredClone(props)
		for (const campo of DINHEIROS) c[campo] = dinheiro(props[campo], campo, POSITIVOS.includes(campo))
		if (!Number.isInteger(props.prazoMeses) || props.prazoMeses < 1 || props.prazoMeses > 420)
			invalida('prazoMeses')
		if (props.valorAvaliacao !== null) c.valorAvaliacao = dinheiro(props.valorAvaliacao, 'valorAvaliacao')
		for (const campo of PERCENTUAIS) if (props[campo] !== null) c[campo] = percentual(props[campo], campo)
		for (const campo of TEXTOS) if (props[campo] !== null) c[campo] = texto(props[campo], campo)
		for (const [campo, minimo] of Object.entries(MESES) as [keyof typeof MESES, number][])
			if (props[campo] !== null) c[campo] = meses(props[campo], campo, minimo)
		if (props.dataSimulacao !== null) c.dataSimulacao = data(props.dataSimulacao, 'dataSimulacao')
		c.perguntas = perguntas(props.perguntas)
		c.pdf = props.pdf === null ? null : pdf(props.pdf, props.processoId)
		new Id(props.id)
		new Id(props.processoId)
		new Id(props.registradaPor)
		return new Simulacao(c)
	}

	get id() {
		return new Id(this.props.id)
	}
	get processoId() {
		return this.props.processoId
	}
	get valorFinanciado() {
		return this.props.valorFinanciado
	}
	get dataSimulacao() {
		return this.props.dataSimulacao
	}
	get pdf() {
		return this.props.pdf ? { ...this.props.pdf } : null
	}
	toProps(): SimulacaoProps {
		return structuredClone(this.props)
	}
}
