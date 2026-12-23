import { describe, expect, it } from 'bun:test'
import {
	BANCOS_DO_PROCESSO,
	ETAPAS_ENCERRADAS_PROCESSO as ENCERRADAS_NO_SCHEMA,
	ETAPAS_VIVAS_PROCESSO,
	etapaProcesso,
} from '@shared/db/drizzle/schema'
import { pdfDoProcesso, valores } from '@test/support/financiamento'
import {
	Banco,
	EtapaProcesso as E,
	ETAPAS_ENCERRADAS_PROCESSO,
	NOME_DO_BANCO,
	ResultadoAnaliseCredito as R,
	SITUACAO_NO_APP,
	TipoRetorno,
} from '../enums'
import { ProcessoCaixa, RetornoCaixa, Simulacao } from './index'
import { CONDICAO_DO_CREDITO, TRANSICOES } from './ProcessoCaixa'

const id = () => crypto.randomUUID()
const novo = () => ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
export const numeros = valores
/** Processo, autor e o PDF daquele processo: toda simulação nova tem o arquivo da Caixa. */
const comPdf = () => {
	const processoId = id()
	return { processoId, registradaPor: id(), pdf: pdfDoProcesso(processoId) }
}
/** O modelo de 23/09: a Caixa devolve conformidade ou inconformidade, e conformidade encerra. */
const etapas = [
	'DOCUMENTOS_RECEBIDOS',
	'ANALISE_CREDITO',
	'SIMULACAO',
	'AGUARDANDO_ASSINATURA',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'INCONFORME',
	'CONFORME',
	'CANCELADO',
	'CREDITO_NAO_APROVADO',
] as const
/**
 * O que `avancar` aceita. As duas saídas de documentos recebidos (crédito aprovado ou não) não passam
 * por ele: só `registrarAnaliseDeCredito`, que grava o resultado junto (task 65).
 */
const destinos: Record<E, readonly E[]> = {
	DOCUMENTOS_RECEBIDOS: [],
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
const analise = (resultado: R, condicao: string | null = null) => ({
	resultado,
	condicao,
	em: new Date(),
	por: id(),
})
/** O crédito que cada etapa pede: nenhum antes da análise, recusado depois dela e aprovado no resto. */
const creditoDaEtapa = (etapa: E) =>
	etapa === E.DOCUMENTOS_RECEBIDOS
		? null
		: etapa === E.CREDITO_NAO_APROVADO
			? analise(R.RECUSADO)
			: analise(R.APROVADO_30)
const naEtapa = (etapa: E) =>
	ProcessoCaixa.restore({
		...novo().toProps(),
		etapa,
		protocolo: null,
		encerradoEm: ETAPAS_ENCERRADAS_PROCESSO.has(etapa) ? new Date() : null,
		credito: creditoDaEtapa(etapa),
	})
describe('ProcessoCaixa', () => {
	for (const de of etapas)
		for (const para of etapas)
			it(`${de} → ${para}`, () => {
				const p = naEtapa(de as E)
				if (destinos[de].includes(para as E)) {
					p.avancar(para as E)
					expect(String(p.etapa)).toBe(para)
					expect(p.encerradoEm !== null).toBe(ETAPAS_ENCERRADAS_PROCESSO.has(para as E))
				} else expect(() => p.avancar(para as E)).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			})
	for (const props of [
		{ etapa: 'INEXISTENTE' },
		{ etapa: 'APROVADO' },
		{ etapa: E.CONFORME },
		{ etapa: E.CANCELADO },
		{ protocolo: '   ' },
		{ encerradoEm: new Date() },
	])
		it(`recusa corrupção ${JSON.stringify(props)}`, () => {
			expect(() =>
				ProcessoCaixa.restore({ ...novo().toProps(), ...props } as Parameters<
					typeof ProcessoCaixa.restore
				>[0]),
			).toThrow('PROCESSO_CORROMPIDO')
		})
	it('traduz as dez etapas para o app', () => {
		expect(Object.keys(SITUACAO_NO_APP).sort()).toEqual([...etapas].sort())
		expect(etapas.map(e => String(SITUACAO_NO_APP[e]))).toEqual([
			'EM_ANDAMENTO',
			'EM_ANDAMENTO',
			'EM_ANDAMENTO',
			'AGUARDANDO_ASSINATURA',
			'EM_ANDAMENTO',
			'EM_ANDAMENTO',
			'INCONFORME',
			'CONFORME',
			'CANCELADO',
			'EM_ANDAMENTO',
		])
	})
})
/**
 * A análise de crédito (task 65, decisão 7 da reunião de 29/09): entre os documentos e a simulação.
 * Aprovado segue; recusado e condicionado encerram o processo.
 */
describe('ProcessoCaixa · análise de crédito', () => {
	const por = id()
	for (const resultado of [R.APROVADO_30, R.APROVADO_25])
		it(`${resultado} leva à análise de crédito, viva, com o resultado gravado`, () => {
			const p = naEtapa(E.DOCUMENTOS_RECEBIDOS)
			p.registrarAnaliseDeCredito(resultado, null, por)
			expect(p.etapa).toBe(E.ANALISE_CREDITO)
			expect(p.estaVivo).toBe(true)
			expect(p.credito).toMatchObject({ resultado, condicao: null, por })
			expect(p.credito?.em).toBeInstanceOf(Date)
			expect(() => ProcessoCaixa.restore(p.toProps())).not.toThrow()
		})
	it('recusado encerra em crédito não aprovado', () => {
		const p = naEtapa(E.DOCUMENTOS_RECEBIDOS)
		p.registrarAnaliseDeCredito(R.RECUSADO, null, por)
		expect(p.etapa).toBe(E.CREDITO_NAO_APROVADO)
		expect(p.estaVivo).toBe(false)
		expect(p.encerradoEm).toBeInstanceOf(Date)
		expect(() => ProcessoCaixa.restore(p.toProps())).not.toThrow()
	})
	it('condicionado encerra e guarda a condição aparada', () => {
		const p = naEtapa(E.DOCUMENTOS_RECEBIDOS)
		p.registrarAnaliseDeCredito(R.CONDICIONADO, '  entrada de R$ 20 mil  ', por)
		expect(p.etapa).toBe(E.CREDITO_NAO_APROVADO)
		expect(p.credito?.condicao).toBe('entrada de R$ 20 mil')
		expect(p.encerradoEm).toBeInstanceOf(Date)
	})
	for (const condicao of [null, '', '   ', 'x', 'x'.repeat(CONDICAO_DO_CREDITO.maximo + 1)])
		it(`condicionado sem condição válida é recusado (${JSON.stringify(condicao)?.slice(0, 12)})`, () => {
			const p = naEtapa(E.DOCUMENTOS_RECEBIDOS)
			expect(() => p.registrarAnaliseDeCredito(R.CONDICIONADO, condicao, por)).toThrow(
				'ANALISE_DE_CREDITO_INVALIDA',
			)
			expect(p.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
			expect(p.credito).toBeNull()
		})
	it('a condição conta em pontos de código: um emoji é um caractere', () => {
		const p = naEtapa(E.DOCUMENTOS_RECEBIDOS)
		p.registrarAnaliseDeCredito(R.CONDICIONADO, '👍'.repeat(CONDICAO_DO_CREDITO.maximo), por)
		expect(p.etapa).toBe(E.CREDITO_NAO_APROVADO)
	})
	for (const resultado of [R.APROVADO_30, R.APROVADO_25, R.RECUSADO])
		it(`${resultado} não leva condição`, () =>
			expect(() => naEtapa(E.DOCUMENTOS_RECEBIDOS).registrarAnaliseDeCredito(resultado, 'algo', por)).toThrow(
				'ANALISE_DE_CREDITO_INVALIDA',
			))
	it('resultado fora da lista é recusado', () =>
		expect(() =>
			naEtapa(E.DOCUMENTOS_RECEBIDOS).registrarAnaliseDeCredito('APROVADO_50' as R, null, por),
		).toThrow('ANALISE_DE_CREDITO_INVALIDA'))
	for (const etapa of etapas.filter(e => e !== 'DOCUMENTOS_RECEBIDOS'))
		it(`só se registra em documentos recebidos (${etapa})`, () => {
			const p = naEtapa(etapa as E)
			expect(() => p.registrarAnaliseDeCredito(R.APROVADO_30, null, por)).toThrow(
				'TRANSICAO_DE_PROCESSO_INVALIDA',
			)
			expect(String(p.etapa)).toBe(etapa)
		})
	for (const [etapa, credito] of [
		[E.DOCUMENTOS_RECEBIDOS, analise(R.APROVADO_30)],
		[E.ANALISE_CREDITO, null],
		[E.ANALISE_CREDITO, analise(R.RECUSADO)],
		[E.CREDITO_NAO_APROVADO, null],
		[E.CREDITO_NAO_APROVADO, analise(R.APROVADO_25)],
		[E.SIMULACAO, analise(R.CONDICIONADO, 'entrada maior')],
		[E.ANALISE_CREDITO, analise(R.APROVADO_30, 'sobrou')],
		[E.CREDITO_NAO_APROVADO, analise(R.CONDICIONADO, null)],
	] as const)
		it(`restore recusa ${etapa} com ${credito?.resultado ?? 'nenhum crédito'}${credito?.condicao ? ' e condição' : ''}`, () =>
			expect(() =>
				ProcessoCaixa.restore({
					...naEtapa(etapa).toProps(),
					credito,
				}),
			).toThrow('PROCESSO_CORROMPIDO'))
	/** O processo aberto antes da task 65 passou dos documentos sem análise: continua válido. */
	for (const etapa of [E.SIMULACAO, E.AGUARDANDO_ASSINATURA, E.CONFORME, E.CANCELADO])
		it(`o processo de antes da análise, em ${etapa}, sem crédito, é válido`, () =>
			expect(() => ProcessoCaixa.restore({ ...naEtapa(etapa).toProps(), credito: null })).not.toThrow())
	it('o cancelamento depois do crédito aprovado mantém o resultado', () => {
		const p = naEtapa(E.ANALISE_CREDITO)
		p.cancelar()
		expect(p.etapa).toBe(E.CANCELADO)
		expect(p.credito?.resultado).toBe(R.APROVADO_30)
		expect(() => ProcessoCaixa.restore(p.toProps())).not.toThrow()
	})
})
describe('ProcessoCaixa · aceite da simulação', () => {
	it('o aceite leva a simulação para AGUARDANDO_ASSINATURA', () => {
		const p = naEtapa(E.SIMULACAO)
		p.registrarAceite(crypto.randomUUID())
		expect(p.etapa).toBe(E.AGUARDANDO_ASSINATURA)
	})
	for (const etapa of [E.DOCUMENTOS_RECEBIDOS, E.AGUARDANDO_ASSINATURA, E.EM_ANALISE])
		it(`sem simulação aberta não há aceite (${etapa})`, () =>
			expect(() => naEtapa(etapa).registrarAceite(crypto.randomUUID())).toThrow(
				'TRANSICAO_DE_PROCESSO_INVALIDA',
			))
	it('o envio à Caixa só sai de AGUARDANDO_ASSINATURA', () => {
		expect(() => naEtapa(E.SIMULACAO).registrarEnvio('P-1', new Date(), Banco.CAIXA)).toThrow(
			'TRANSICAO_DE_PROCESSO_INVALIDA',
		)
		const p = naEtapa(E.AGUARDANDO_ASSINATURA)
		p.registrarEnvio('P-1', new Date(), Banco.CAIXA)
		expect(p.etapa).toBe(E.DOCUMENTACAO_ENVIADA)
	})
})
/**
 * Task 33 (decidida pelo Gabriel em 12/10): o banco que analisa o processo fica gravado no envio, quando os
 * documentos saem da DW para ele. É o que a resposta ao titular (art. 18, VII da LGPD) diz.
 */
describe('ProcessoCaixa · o banco do envio', () => {
	const enviadoAo = (banco: Banco) => {
		const p = naEtapa(E.AGUARDANDO_ASSINATURA)
		p.registrarEnvio('P-1', new Date(), banco)
		return p
	}

	it('nasce sem banco, e o envio grava o banco escolhido', () => {
		expect(novo().toProps().banco).toBeNull()
		expect(enviadoAo(Banco.BANCO_DO_BRASIL).toProps().banco).toBe(Banco.BANCO_DO_BRASIL)
		expect(enviadoAo(Banco.BANCO_DO_BRASIL).banco).toBe(Banco.BANCO_DO_BRASIL)
	})

	it('o envio com banco fora da lista é recusado, e o processo fica onde estava', () => {
		const p = naEtapa(E.AGUARDANDO_ASSINATURA)
		expect(() => p.registrarEnvio('P-1', new Date(), 'NUBANK' as Banco)).toThrow('PROCESSO_CORROMPIDO')
		expect(p.etapa).toBe(E.AGUARDANDO_ASSINATURA)
		expect(p.toProps().banco).toBeNull()
	})

	it('recusa restaurar processo com banco fora da lista, ou enviado sem banco; sem protocolo, é o envio por fora', () => {
		const enviado = enviadoAo(Banco.CAIXA).toProps()
		// o envio que a gerente registra ao avançar pode não ter protocolo (revisão da #441), mas tem banco (a segunda)
		expect(ProcessoCaixa.restore({ ...enviado, protocolo: null }).protocolo).toBeNull()
		expect(() => ProcessoCaixa.restore({ ...enviado, banco: null })).toThrow('PROCESSO_CORROMPIDO')
		expect(() => ProcessoCaixa.restore({ ...enviado, banco: 'CEF' as Banco })).toThrow('PROCESSO_CORROMPIDO')
		expect(ProcessoCaixa.restore(enviado).banco).toBe(Banco.CAIXA)
	})

	it('o processo de antes da task, sem o campo, lê como sem banco', () => {
		const { banco: _, ...semCampo } = novo().toProps()
		expect(ProcessoCaixa.restore(semCampo).banco).toBeNull()
	})

	it('a lista do domínio é a do CHECK do banco', () => {
		expect([...BANCOS_DO_PROCESSO].sort()).toEqual(Object.values(Banco).sort())
	})

	it('cada banco da lista tem o nome por extenso que o titular lê', () => {
		expect(Object.keys(NOME_DO_BANCO).sort()).toEqual(Object.values(Banco).sort())
		expect(NOME_DO_BANCO[Banco.CAIXA]).toBe('Caixa Econômica Federal')
	})
})

/**
 * Task 40: a data do envio é conferida pelo dia de Fortaleza, como a tela da C02 faz. O dia, e não o
 * instante: para "hoje" a tela manda o agora do navegador, que pode estar uns minutos adiantado.
 */
describe('ProcessoCaixa · a data do envio à Caixa', () => {
	// 09/10/2026, 15h em Fortaleza (-03:00)
	const AGORA = new Date('2026-10-09T18:00:00.000Z')
	const enviar = (enviadoEm: Date, agora = AGORA) => {
		const p = naEtapa(E.AGUARDANDO_ASSINATURA)
		p.registrarEnvio('P-1', enviadoEm, Banco.CAIXA, agora)
		return p
	}

	it('hoje passa, mesmo com o relógio do navegador 5 minutos adiantado', () => {
		expect(enviar(new Date(AGORA.getTime() + 5 * 60_000)).etapa).toBe(E.DOCUMENTACAO_ENVIADA)
	})

	it('23h59 de hoje em Fortaleza passa', () => {
		expect(enviar(new Date('2026-10-10T02:59:00.000Z')).etapa).toBe(E.DOCUMENTACAO_ENVIADA)
	})

	it('00h00 de amanhã em Fortaleza é recusado, e o processo fica onde estava', () => {
		const p = naEtapa(E.AGUARDANDO_ASSINATURA)
		expect(() => p.registrarEnvio('P-1', new Date('2026-10-10T03:00:00.000Z'), Banco.CAIXA, AGORA)).toThrow(
			'ENVIADO_EM_NO_FUTURO',
		)
		expect(p.etapa).toBe(E.AGUARDANDO_ASSINATURA)
		expect(p.toProps().enviadoEm).toBeNull()
	})

	/** O mesmo dia em UTC, mas o dia seguinte em Fortaleza: o que conta é o dia de lá. */
	it('agora às 23h e o envio à 01h do dia seguinte é recusado', () => {
		const agora = new Date('2026-10-10T02:00:00.000Z') // 23h do dia 9 em Fortaleza
		expect(() => enviar(new Date('2026-10-10T04:00:00.000Z'), agora)).toThrow('ENVIADO_EM_NO_FUTURO')
	})

	it('um dia de antes passa', () => {
		expect(enviar(new Date('2026-09-30T15:00:00.000Z')).etapa).toBe(E.DOCUMENTACAO_ENVIADA)
	})

	it('o ano antes de 2000 é recusado: o mesmo piso da tela', () => {
		expect(() => enviar(new Date('1999-12-31T15:00:00.000Z'))).toThrow('ENVIADO_EM_INVALIDO')
		expect(enviar(new Date('2000-01-01T15:00:00.000Z')).etapa).toBe(E.DOCUMENTACAO_ENVIADA)
	})
})
/**
 * Simulação nova só antes do aceite, onde a C02 oferece `CADASTRAR_SIMULACAO` (spec do Hub do
 * correspondente, tabela da C01). Depois do aceite o cliente assina em cima da simulação aceita: uma
 * nova, registrada pela URL, mudava os números sem novo aceite nem volta de etapa (decisões da
 * supertask de 29/09, item 1).
 */
describe('ProcessoCaixa · em que etapa a simulação nova entra', () => {
	it('com o crédito aprovado, a primeira simulação leva o processo à simulação', () => {
		const p = naEtapa(E.ANALISE_CREDITO)
		p.registrarSimulacao()
		expect(p.etapa).toBe(E.SIMULACAO)
	})
	it('em simulação, refazer a simulação mantém a etapa', () => {
		const p = naEtapa(E.SIMULACAO)
		p.registrarSimulacao()
		expect(p.etapa).toBe(E.SIMULACAO)
	})
	/**
	 * Task 03, decisão 1 de 29/09: depois do aceite o banco pode mudar as condições, e o processo volta. Desde
	 * a task 87 (08/10) a volta é o `refazerSimulacao`, com motivo; a simulação nova direto é recusada.
	 */
	it('aguardando assinatura, recusa a simulação nova direto: a volta é pelo Refazer', () => {
		const p = naEtapa(E.AGUARDANDO_ASSINATURA)
		expect(p.aceitaSimulacao).toBe(false)
		expect(() => p.registrarSimulacao()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
		p.refazerSimulacao()
		expect(p.etapa).toBe(E.SIMULACAO)
		expect(p.aceitaSimulacao).toBe(true)
	})
	for (const etapa of [
		E.DOCUMENTOS_RECEBIDOS,
		E.DOCUMENTACAO_ENVIADA,
		E.EM_ANALISE,
		E.INCONFORME,
		E.CONFORME,
		E.CANCELADO,
		E.CREDITO_NAO_APROVADO,
	])
		it(`antes da análise de crédito, depois do envio, ou encerrado, recusa (${etapa})`, () => {
			const p = naEtapa(etapa)
			expect(() => p.registrarSimulacao()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			expect(p.etapa).toBe(etapa)
			expect(p.aceitaSimulacao).toBe(false)
		})
	it('aceitaSimulacao diz o mesmo que registrarSimulacao', () => {
		expect(naEtapa(E.ANALISE_CREDITO).aceitaSimulacao).toBe(true)
		expect(naEtapa(E.SIMULACAO).aceitaSimulacao).toBe(true)
	})
})
describe('ProcessoCaixa · retorno da Caixa', () => {
	for (const etapa of [E.EM_ANALISE, E.INCONFORME])
		it(`conformidade em ${etapa} encerra em CONFORME`, () => {
			const p = naEtapa(etapa)
			p.registrarRetorno(TipoRetorno.CONFORMIDADE, [])
			expect(p.etapa).toBe(E.CONFORME)
			expect(p.estaVivo).toBe(false)
			expect(p.encerradoEm).toBeInstanceOf(Date)
		})
	it('não está em conformidade leva a INCONFORME, venha ou não para o corretor', () => {
		const p = naEtapa(E.EM_ANALISE)
		p.registrarRetorno(TipoRetorno.INCONFORMIDADE, [])
		expect(p.etapa).toBe(E.INCONFORME)
	})
	it('corrigido, o correspondente reenvia e volta à análise', () => {
		const p = naEtapa(E.INCONFORME)
		p.reenviar()
		expect(p.etapa).toBe(E.EM_ANALISE)
	})
	it('inconformidade para o corretor leva a INCONFORME', () => {
		const p = naEtapa(E.EM_ANALISE)
		p.registrarRetorno(TipoRetorno.INCONFORMIDADE, [])
		expect(p.etapa).toBe(E.INCONFORME)
	})
	it('outra inconformidade com o processo inconforme o mantém INCONFORME', () => {
		const p = naEtapa(E.INCONFORME)
		p.registrarRetorno(TipoRetorno.INCONFORMIDADE, [])
		expect(p.etapa).toBe(E.INCONFORME)
	})
	/**
	 * Conformidade com a correção do corretor aberta deixava o processo CONFORME com a pendência
	 * viva: a B08 mostrava "Corrigido" e "Registrar contrato" juntos (anexo B, item 35). Recusa.
	 */
	it('conformidade com correção do corretor em aberto é recusada, e o processo fica INCONFORME', () => {
		const p = naEtapa(E.INCONFORME)
		const aberta = id()
		expect(() => p.registrarRetorno(TipoRetorno.CONFORMIDADE, [aberta])).toThrow('CORRECAO_EM_ABERTO')
		expect(p.etapa).toBe(E.INCONFORME)
		expect(p.encerradoEm).toBeNull()
	})
	it('outra inconformidade com correção em aberto continua aceita', () => {
		const p = naEtapa(E.INCONFORME)
		p.registrarRetorno(TipoRetorno.INCONFORMIDADE, [id()])
		expect(p.etapa).toBe(E.INCONFORME)
	})
	for (const etapa of [
		E.DOCUMENTOS_RECEBIDOS,
		E.ANALISE_CREDITO,
		E.SIMULACAO,
		E.AGUARDANDO_ASSINATURA,
		E.DOCUMENTACAO_ENVIADA,
	])
		for (const tipo of Object.values(TipoRetorno))
			it(`${tipo} antes da análise é recusado (${etapa})`, () =>
				expect(() => naEtapa(etapa).registrarRetorno(tipo, [])).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA'))
	for (const etapa of [E.CONFORME, E.CANCELADO, E.CREDITO_NAO_APROVADO])
		it(`processo encerrado em ${etapa} não recebe retorno`, () =>
			expect(() => naEtapa(etapa).registrarRetorno(TipoRetorno.INCONFORMIDADE, [])).toThrow(
				'TRANSICAO_DE_PROCESSO_INVALIDA',
			))
})
describe('ProcessoCaixa · cancelamento', () => {
	const vivas = [
		E.DOCUMENTOS_RECEBIDOS,
		E.ANALISE_CREDITO,
		E.SIMULACAO,
		E.AGUARDANDO_ASSINATURA,
		E.DOCUMENTACAO_ENVIADA,
		E.EM_ANALISE,
		E.INCONFORME,
	]

	for (const etapa of vivas)
		it(`encerra o processo vivo em ${etapa}`, () => {
			const p = naEtapa(etapa)
			p.cancelar()
			expect(p.etapa).toBe(E.CANCELADO)
			expect(p.estaVivo).toBe(false)
			expect(p.encerradoEm).toBeInstanceOf(Date)
			expect(() => ProcessoCaixa.restore(p.toProps())).not.toThrow()
		})

	for (const etapa of [E.CONFORME, E.CANCELADO, E.CREDITO_NAO_APROVADO])
		it(`recusa encerrar de novo o que já terminou em ${etapa}`, () => {
			expect(() => naEtapa(etapa).cancelar()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
		})

	it('nenhuma etapa da Caixa avança para CANCELADO', () => {
		for (const destinos of Object.values(TRANSICOES)) expect(destinos).not.toContain(E.CANCELADO)
	})

	/**
	 * O índice do processo vivo e o CHECK do encerramento saem de `ETAPAS_VIVAS_PROCESSO`, na forma
	 * positiva. Se uma etapa nova entrar no enum sem ser classificada, este teste quebra antes de o
	 * banco aceitar dois processos vivos na mesma negociação.
	 */
	it('vivas e encerradas do schema particionam o enum e batem com o domínio', () => {
		const vivasDoSchema: string[] = [...ETAPAS_VIVAS_PROCESSO]
		const encerradasDoSchema: string[] = [...ENCERRADAS_NO_SCHEMA]
		expect(vivasDoSchema.filter(e => encerradasDoSchema.includes(e))).toEqual([])
		expect([...vivasDoSchema, ...encerradasDoSchema].sort()).toEqual([...etapaProcesso.enumValues].sort())
		expect([...ETAPAS_ENCERRADAS_PROCESSO].map(String).sort()).toEqual(encerradasDoSchema.sort())
		expect([...etapaProcesso.enumValues].map(String).sort()).toEqual(Object.values(E).map(String).sort())
	})
})
describe('Simulacao', () => {
	/** Gabriel, 23/09: "o fgts eh enviado do cliente, n tem nada a ver com a simulacao". */
	it('não tem fgts: o FGTS é documento do cliente, não valor da operação', () =>
		expect('fgts' in Simulacao.criar({ ...numeros, ...comPdf() }).toProps()).toBe(false))
	it('aceita os números da Caixa sem fechar a conta', () =>
		expect(Simulacao.criar({ ...numeros, ...comPdf() }).valorFinanciado).toBe('145000.00'))
	for (const campo of [
		'valorUnidade',
		'rendaConsiderada',
		'entrada',
		'subsidio',
		'valorFinanciado',
		'parcelaEstimada',
	])
		for (const valor of ['-1.00', 'NaN', 'Infinity', '1.001', '10000000000.00'])
			it(`recusa ${campo}=${valor}`, () =>
				expect(() => Simulacao.criar({ ...numeros, [campo]: valor, ...comPdf() })).toThrow(
					'SIMULACAO_INVALIDA',
				))
	for (const prazoMeses of [0, 421, 1.5, NaN])
		it(`recusa prazo ${prazoMeses}`, () =>
			expect(() => Simulacao.criar({ ...numeros, prazoMeses, ...comPdf() })).toThrow('SIMULACAO_INVALIDA'))
	for (const campo of ['valorFinanciado', 'parcelaEstimada'])
		it(`recusa ${campo} zero`, () =>
			expect(() => Simulacao.criar({ ...numeros, [campo]: '0.00', ...comPdf() })).toThrow(
				'SIMULACAO_INVALIDA',
			))
})
describe('RetornoCaixa', () => {
	const criar = (tipo: TipoRetorno, abrePendencia: boolean) =>
		RetornoCaixa.criar({
			processoId: id(),
			tipo,
			abrePendencia,
			descricao: 'Resposta Caixa',
			recebidoEm: new Date(),
			registradoPor: id(),
		})
	it('só a inconformidade que abriu pendência se resolve, e uma vez', () => {
		const r = criar(TipoRetorno.INCONFORMIDADE, true)
		r.resolver(id())
		expect(r.resolvidoEm).toBeInstanceOf(Date)
		expect(() => r.resolver(id())).toThrow('PENDENCIA_JA_RESOLVIDA')
	})
	it('inconformidade que ficou com o correspondente não tem o que resolver', () =>
		expect(() => criar(TipoRetorno.INCONFORMIDADE, false).resolver(id())).toThrow(
			'RETORNO_NAO_ADMITE_RESOLUCAO',
		))
	it('conformidade não se resolve', () =>
		expect(() => criar(TipoRetorno.CONFORMIDADE, false).resolver(id())).toThrow(
			'RETORNO_NAO_ADMITE_RESOLUCAO',
		))
	it('conformidade não abre pendência', () =>
		expect(() => criar(TipoRetorno.CONFORMIDADE, true)).toThrow('RETORNO_NAO_ADMITE_RESOLUCAO'))
})

describe('Simulacao · os campos do PDF da Caixa', () => {
	const processoId = id()
	const nova = (mudar: Record<string, unknown> = {}) =>
		Simulacao.criar({
			...valores,
			processoId,
			registradaPor: id(),
			pdf: pdfDoProcesso(processoId),
			...mudar,
		} as Parameters<typeof Simulacao.criar>[0])
	const campoDoErro = (mudar: Record<string, unknown>) => {
		try {
			nova(mudar)
		} catch (erro) {
			return {
				code: (erro as { code: string }).code,
				campo: (erro as { details: { campo: string } }).details.campo,
			}
		}
		return null
	}

	it('guarda tudo o que o correspondente conferiu, com perguntas e o PDF', () => {
		const p = nova().toProps()
		expect(p).toMatchObject({
			...valores,
			processoId,
			pdf: { tipo: 'application/pdf', tamanhoBytes: 48_213 },
		})
		expect(p.perguntas?.maisDeUmComprador).toBe(true)
	})

	for (const [campo, valor] of [
		['valorAvaliacao', '1.000,00'],
		['cotaMaximaPct', '100.01'],
		['cotaMaximaPct', '80,5'],
		['comprometimentoRendaPct', '-1'],
		['descontoJurosPct', '101'],
		['sistemaAmortizacao', '   '],
		['jurosNominais', 'x'.repeat(121)],
		['jurosEfetivos', ''],
		['itemProduto', ''],
		['seguradora', 'x'.repeat(121)],
		['dataSimulacao', '20/09/2026'],
		['dataSimulacao', '2026-02-31'],
		['prazoMaximoMeses', 421],
		['prazoMaximoMeses', 0],
		['carenciaMeses', -1],
		['prazoConstrucaoMeses', 1.5],
	] as const)
		it(`recusa ${campo}=${JSON.stringify(valor)}`, () =>
			expect(campoDoErro({ [campo]: valor })).toEqual({ code: 'SIMULACAO_INVALIDA', campo }))

	it('opcionais podem vir nulos; texto é aparado e percentual normalizado', () => {
		const p = nova({
			prazoMaximoMeses: null,
			seguradora: null,
			tipoPagamento: null,
			descontoJurosPct: null,
			tipoPessoa: null,
			tipoFinanciamento: null,
			cidade: null,
			sistemaAmortizacao: '  PRICE / TR  ',
			cotaMaximaPct: '80',
		}).toProps()
		expect(p.sistemaAmortizacao).toBe('PRICE / TR')
		expect(p.cotaMaximaPct).toBe('80.00')
	})

	/** Spec 2026-09-28-simulacao-campos-opcionais: só o PDF e os sete valores de base são exigidos. */
	it('salva só com o PDF e os valores de base: os oito campos do PDF e as perguntas vêm vazios', () => {
		const p = nova({
			valorAvaliacao: null,
			cotaMaximaPct: null,
			comprometimentoRendaPct: null,
			sistemaAmortizacao: null,
			jurosNominais: null,
			jurosEfetivos: null,
			itemProduto: null,
			dataSimulacao: null,
			perguntas: Simulacao.SEM_PERGUNTAS,
		}).toProps()
		expect(p.valorAvaliacao).toBeNull()
		expect(p.dataSimulacao).toBeNull()
		expect(p.perguntas).toEqual(Simulacao.SEM_PERGUNTAS)
	})

	it('cada pergunta é opcional sozinha', () => {
		const p = nova({ perguntas: { ...Simulacao.SEM_PERGUNTAS, servidorPublico: false } }).toProps()
		expect(p.perguntas.servidorPublico).toBe(false)
		expect(p.perguntas.fgtsTresAnos).toBeNull()
	})

	it('pergunta com algo que não é sim, não ou vazio é recusada', () =>
		expect(campoDoErro({ perguntas: { ...valores.perguntas, servidorPublico: 'talvez' } })).toEqual({
			code: 'SIMULACAO_INVALIDA',
			campo: 'perguntas.servidorPublico',
		}))

	for (const campo of ['valorUnidade', 'valorFinanciado', 'parcelaEstimada', 'prazoMeses'] as const)
		it(`valor de base continua obrigatório: sem ${campo}, recusa`, () =>
			expect(campoDoErro({ [campo]: null })).toEqual({ code: 'SIMULACAO_INVALIDA', campo }))

	it('o PDF tem de ser deste processo: o de outro processo nunca vira desta simulação', () => {
		expect(campoDoErro({ pdf: pdfDoProcesso(id()) })).toEqual({ code: 'SIMULACAO_INVALIDA', campo: 'pdf' })
		expect(campoDoErro({ pdf: { ...pdfDoProcesso(processoId), tipo: 'text/plain' } })).toEqual({
			code: 'SIMULACAO_INVALIDA',
			campo: 'pdf',
		})
		expect(campoDoErro({ pdf: { ...pdfDoProcesso(processoId), tamanhoBytes: 0 } })).toEqual({
			code: 'SIMULACAO_INVALIDA',
			campo: 'pdf',
		})
	})

	it('restaura a simulação antiga, de antes do PDF, com tudo o que é novo nulo', () => {
		const antiga = Simulacao.restore({
			id: id(),
			processoId,
			registradaPor: id(),
			registradaEm: new Date('2026-09-01'),
			valorUnidade: '180000.00',
			rendaConsiderada: '3500.00',
			entrada: '10000.00',
			subsidio: '30000.00',
			valorFinanciado: '145000.00',
			prazoMeses: 420,
			parcelaEstimada: '850.00',
			...Simulacao.SEM_CAMPOS_DO_PDF,
		})
		expect(antiga.pdf).toBeNull()
		expect(antiga.toProps().perguntas).toEqual(Simulacao.SEM_PERGUNTAS)
	})

	it('valor mal formado é recusado do mesmo jeito venha do leitor ou da mão', () => {
		const doLeitor = campoDoErro({ valorUnidade: 'R$ 1.234,56' })
		const digitado = campoDoErro({ valorUnidade: 'R$ 1.234,56', dataSimulacao: '2026-01-01' })
		expect(doLeitor).toEqual({ code: 'SIMULACAO_INVALIDA', campo: 'valorUnidade' })
		expect(digitado).toEqual(doLeitor)
	})
})
