import type { DomainErrors } from '@financeiro/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { EtapaFinanceiro as E, FormaDePagamento, ORDEM_DO_FINANCEIRO } from '../enums'

/** O número da nota como a prefeitura o imprime; o limite do `varchar(60)` da coluna, contado em caracteres (code points), como o Postgres e o site contam. */
export const NUMERO_DA_NOTA = { maximo: 60 } as const

/**
 * O maior valor que `numeric(12, 2)` guarda: dez dígitos inteiros. Acima disso o Postgres recusa, e a
 * recusa chegaria como 500 em vez de 400.
 */
const VALOR = /^\d{1,10}(\.\d{1,2})?$/
const DATA = /^\d{4}-\d{2}-\d{2}$/

/**
 * O fuso do negócio. João Pessoa e Fortaleza estão em -03:00 o ano inteiro (ver `hub/objects/Relogio.ts`):
 * "hoje" é o dia civil de lá, e não o de UTC, que vira à meia-noite de Londres.
 */
const FUSO_MS = 3 * 60 * 60 * 1000
const hojeNoNegocio = (agora: Date): string => new Date(agora.getTime() - FUSO_MS).toISOString().slice(0, 10)

export interface FinanceiroProps {
	id: string
	negociacaoId: string
	/** O processo que chegou a `CONFORME` e abriu este registro. */
	processoId: string
	etapa: E
	/** Datas de negócio (`aaaa-mm-dd`), informadas por quem registra; não são o instante do registro. */
	prefeituraPagouEm: string | null
	notaNumero: string | null
	notaEmitidaEm: string | null
	/** Reais, com duas casas (`"4500.00"`), como `numeric(12, 2)` volta do banco. */
	notaValor: string | null
	pagamentoEm: string | null
	pagamentoValor: string | null
	pagamentoForma: FormaDePagamento | null
	criadoEm: Date
	atualizadoEm: Date
	encerradoEm: Date | null
}

export interface NotaEmitida {
	numero: string
	emitidaEm: string
	valor: string
}

export interface PagamentoEfetuado {
	pagoEm: string
	valor: string
	forma: FormaDePagamento
}

const invalido = (motivo: string, dados: Record<string, unknown> = {}): never => {
	throw new BaseError<DomainErrors>('FINANCEIRO_INVALIDO', { motivo, ...dados })
}

/** Um dia que existe no calendário e que já chegou, no fuso do negócio. */
function dataPassada(campo: string, valor: string, agora: Date): string {
	const dia = new Date(`${valor}T00:00:00.000Z`)
	if (!DATA.test(valor) || Number.isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== valor) {
		invalido('data inexistente', { campo })
	}
	/** "29/09/26" digitado vira 0026 (revisar-pr, #129): antes de 2000 não é data deste negócio. */
	if (valor < '2000-01-01') invalido('data antes de 2000', { campo })
	if (valor > hojeNoNegocio(agora)) invalido('data que ainda não chegou', { campo })
	return valor
}

/** Reais positivos com até duas casas, devolvidos com duas (`"4500"` → `"4500.00"`). */
function dinheiro(campo: string, valor: string): string {
	if (!VALOR.test(valor)) invalido('valor fora do formato', { campo })
	const [inteiro = '0', decimais = ''] = valor.split('.')
	const normalizado = `${BigInt(inteiro)}.${decimais.padEnd(2, '0')}`
	if (/^0\.00$/.test(normalizado)) invalido('valor zerado', { campo })
	return normalizado
}

/** O que cada etapa já registrou: a partir dela, os campos existem; antes, não. */
const REGISTRA: readonly { desde: E; campos: readonly (keyof FinanceiroProps)[] }[] = [
	{ desde: E.PREFEITURA_PAGOU, campos: ['prefeituraPagouEm'] },
	{ desde: E.NOTA_EMITIDA, campos: ['notaNumero', 'notaEmitidaEm', 'notaValor'] },
	{ desde: E.PAGAMENTO_EFETUADO, campos: ['pagamentoEm', 'pagamentoValor', 'pagamentoForma'] },
	{ desde: E.ENCERRADO, campos: ['encerradoEm'] },
]

const posicao = (etapa: E) => ORDEM_DO_FINANCEIRO.indexOf(etapa)

/**
 * O financeiro de uma negociação que chegou a `CONFORME` (decisão 10 da supertask de 29/09, task 68):
 * prefeitura, nota, pagamento e encerramento, em ordem. Um por negociação.
 *
 * Cada etapa registra uma vez e não se corrige por cima: o registro errado fica como está até alguém
 * pedir a correção (fora da task 68). O cliente não vê nada disto.
 */
export class Financeiro extends AggregateRoot {
	private constructor(private props: FinanceiroProps) {
		super(new Id(props.id))
	}

	static abrir(input: { negociacaoId: string; processoId: string }, agora: Date = new Date()): Financeiro {
		return Financeiro.restore({
			id: new Id().value,
			negociacaoId: input.negociacaoId,
			processoId: input.processoId,
			etapa: E.AGUARDANDO_PREFEITURA,
			prefeituraPagouEm: null,
			notaNumero: null,
			notaEmitidaEm: null,
			notaValor: null,
			pagamentoEm: null,
			pagamentoValor: null,
			pagamentoForma: null,
			criadoEm: agora,
			atualizadoEm: agora,
			encerradoEm: null,
		})
	}

	/** Ressuscita do banco revalidando o que as transições garantem: cada etapa com o que registrou. */
	static restore(props: FinanceiroProps): Financeiro {
		const corromper = (motivo: string): never => {
			throw new BaseError<DomainErrors>('FINANCEIRO_CORROMPIDO', { id: props.id, motivo })
		}
		if (!ORDEM_DO_FINANCEIRO.includes(props.etapa)) corromper('etapa desconhecida')
		for (const { desde, campos } of REGISTRA) {
			const deveTer = posicao(props.etapa) >= posicao(desde)
			if (campos.some(campo => (props[campo] !== null) !== deveTer)) {
				corromper(deveTer ? `${desde} sem o que registra` : `registro de ${desde} antes da hora`)
			}
		}
		if (props.pagamentoForma !== null && !Object.values(FormaDePagamento).includes(props.pagamentoForma)) {
			corromper('forma de pagamento desconhecida')
		}
		new Id(props.negociacaoId)
		new Id(props.processoId)
		return new Financeiro(structuredClone(props))
	}

	get negociacaoId(): Id {
		return new Id(this.props.negociacaoId)
	}

	get etapa(): E {
		return this.props.etapa
	}

	toProps(): FinanceiroProps {
		return structuredClone(this.props)
	}

	registrarPagamentoDaPrefeitura(pagoEm: string, agora: Date = new Date()): void {
		this.exigirProxima(E.PREFEITURA_PAGOU)
		const data = dataPassada('pagoEm', pagoEm, agora)
		this.props.prefeituraPagouEm = data
		this.avancar(E.PREFEITURA_PAGOU, agora)
	}

	registrarNota(nota: NotaEmitida, agora: Date = new Date()): void {
		this.exigirProxima(E.NOTA_EMITIDA)
		const numero = nota.numero.trim()
		if (!numero || [...numero].length > NUMERO_DA_NOTA.maximo)
			invalido('número da nota vazio ou longo demais')
		const emitidaEm = dataPassada('emitidaEm', nota.emitidaEm, agora)
		const valor = dinheiro('valor', nota.valor)
		Object.assign(this.props, { notaNumero: numero, notaEmitidaEm: emitidaEm, notaValor: valor })
		this.avancar(E.NOTA_EMITIDA, agora)
	}

	registrarPagamento(pagamento: PagamentoEfetuado, agora: Date = new Date()): void {
		this.exigirProxima(E.PAGAMENTO_EFETUADO)
		const pagoEm = dataPassada('pagoEm', pagamento.pagoEm, agora)
		const valor = dinheiro('valor', pagamento.valor)
		if (!Object.values(FormaDePagamento).includes(pagamento.forma))
			invalido('forma de pagamento desconhecida')
		Object.assign(this.props, { pagamentoEm: pagoEm, pagamentoValor: valor, pagamentoForma: pagamento.forma })
		this.avancar(E.PAGAMENTO_EFETUADO, agora)
	}

	encerrar(agora: Date = new Date()): void {
		this.exigirProxima(E.ENCERRADO)
		this.props.encerradoEm = agora
		this.avancar(E.ENCERRADO, agora)
	}

	/** Antes de validar a entrada: pedir a etapa errada é 409 mesmo com a entrada ruim. */
	private exigirProxima(para: E): void {
		if (ORDEM_DO_FINANCEIRO[posicao(this.props.etapa) + 1] !== para) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_FINANCEIRO_INVALIDA', { de: this.props.etapa, para })
		}
	}

	private avancar(para: E, agora: Date): void {
		this.props.etapa = para
		this.props.atualizadoEm = agora
	}
}
