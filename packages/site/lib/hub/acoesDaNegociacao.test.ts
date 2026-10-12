import { describe, expect, it } from 'bun:test'
import { acoesDaNegociacao, type LeituraParaAcoes, textoSemProcesso } from './acoesDaNegociacao'

const base: LeituraParaAcoes = { etapa: 'INICIADA', financiamento: null }

describe('hub · ações da B08 pela etapa (fase 1E, decisão 13)', () => {
	it('em INICIADA sem processo: trocar e cancelar, sem aviso', () => {
		expect(acoesDaNegociacao(base)).toMatchObject({
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
		})
	})
	it('com processo vivo, a troca some; cancelar continua', () => {
		expect(
			acoesDaNegociacao({
				...base,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				financiamento: { etapa: 'EM_ANALISE' },
			}),
		).toMatchObject({ trocar: 'oculto', cancelar: 'ligado', avisarDesistencia: false })
	})
	/** Task 65: o processo encerrado pelo crédito fica no painel, mas não prende a unidade. */
	/**
	 * Review da #185: o processo encerrado segue na leitura para o corretor ler o resultado, e o
	 * "sem processo" que liberava a sinalização nunca voltava — nenhuma tela recomeçava. A API aceita
	 * um processo novo (só recusa com um vivo).
	 */
	it('com o crédito não aprovado, a troca e a sinalização voltam; nada do processo encerrado se oferece', () => {
		expect(
			acoesDaNegociacao({
				...base,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				financiamento: { etapa: 'CREDITO_NAO_APROVADO' },
			}),
		).toMatchObject({
			trocar: 'ligado',
			cancelar: 'ligado',
			sinalizarDocumentacao: 'ligado',
			aceitarSimulacao: 'oculto',
			registrarContrato: false,
			cadastrarSimulacao: false,
		})
	})
	it('com processo vivo ou em conformidade, não sinaliza de novo', () => {
		for (const etapa of ['DOCUMENTOS_RECEBIDOS', 'ANALISE_CREDITO', 'SIMULACAO', 'INCONFORME', 'CONFORME'])
			expect(
				acoesDaNegociacao({ ...base, etapa: 'FINANCIAMENTO_EM_ANDAMENTO', financiamento: { etapa } })
					.sinalizarDocumentacao,
			).toBe('oculto')
	})
	it('em CONTRATO_ASSINADO, só o aviso ao Gerente', () => {
		expect(acoesDaNegociacao({ ...base, etapa: 'CONTRATO_ASSINADO' })).toMatchObject({
			trocar: 'oculto',
			cancelar: 'oculto',
			avisarDesistencia: true,
		})
	})
	it('encerrada, nada', () => {
		for (const etapa of ['IMOVEL_ENTREGUE', 'CANCELADA'] as const)
			expect(acoesDaNegociacao({ ...base, etapa })).toMatchObject({
				trocar: 'oculto',
				cancelar: 'oculto',
				avisarDesistencia: false,
			})
	})
})

describe('hub · ações da 1D na B08 (fase 1E-b, decisão 13)', () => {
	it('sem processo vivo, antes do contrato: sinalizar a documentação anexada', () => {
		expect(acoesDaNegociacao(base).sinalizarDocumentacao).toBe('ligado')
		expect(acoesDaNegociacao({ ...base, etapa: 'FINANCIAMENTO_EM_ANDAMENTO' }).sinalizarDocumentacao).toBe(
			'ligado',
		)
	})
	it('com processo vivo, ou depois do contrato, não há o que sinalizar', () => {
		expect(acoesDaNegociacao({ ...base, financiamento: { etapa: 'EM_ANALISE' } }).sinalizarDocumentacao).toBe(
			'oculto',
		)
		expect(acoesDaNegociacao({ ...base, etapa: 'CONTRATO_ASSINADO' }).sinalizarDocumentacao).toBe('oculto')
	})
	it('registrar o contrato só com o processo em conformidade (CONFORME)', () => {
		expect(acoesDaNegociacao({ ...base, financiamento: { etapa: 'CONFORME' } }).registrarContrato).toBe(true)
		for (const etapa of ['EM_ANALISE', 'INCONFORME', 'AGUARDANDO_ASSINATURA'])
			expect(acoesDaNegociacao({ ...base, financiamento: { etapa } }).registrarContrato).toBe(false)
		expect(acoesDaNegociacao(base).registrarContrato).toBe(false)
	})
	it('o aceite da simulação só com o processo em SIMULACAO', () => {
		expect(acoesDaNegociacao({ ...base, financiamento: { etapa: 'SIMULACAO' } }).aceitarSimulacao).toBe(
			'ligado',
		)
		for (const etapa of ['DOCUMENTOS_RECEBIDOS', 'AGUARDANDO_ASSINATURA', 'EM_ANALISE'])
			expect(acoesDaNegociacao({ ...base, financiamento: { etapa } }).aceitarSimulacao).toBe('oculto')
	})
	/** Task 45, opção A: o aceite espera a primeira leva, como a API (`DOCUMENTACAO_INCOMPLETA`). */
	it('com documento da primeira leva faltando, o aceite aparece desligado', () => {
		const simulacao = { ...base, financiamento: { etapa: 'SIMULACAO' } }
		expect(acoesDaNegociacao({ ...simulacao, documentacaoQueFalta: ['RG_CPF'] }).aceitarSimulacao).toBe(
			'desligado',
		)
		expect(acoesDaNegociacao({ ...simulacao, documentacaoQueFalta: ['RENDA'] }).aceitarSimulacao).toBe(
			'desligado',
		)
		expect(acoesDaNegociacao({ ...simulacao, documentacaoQueFalta: [] }).aceitarSimulacao).toBe('ligado')
		// fora da simulação, faltar documento não traz o botão de volta
		expect(
			acoesDaNegociacao({ ...base, financiamento: { etapa: 'EM_ANALISE' }, documentacaoQueFalta: ['RG_CPF'] })
				.aceitarSimulacao,
		).toBe('oculto')
	})
})

/**
 * Desde 29/09 o processo em conformidade segue na leitura depois do contrato (decisões da supertask,
 * item 4): o painel mostra os dados e o PDF, e nenhum botão do financiamento volta.
 */
describe('hub · o processo em conformidade depois do contrato', () => {
	it('não oferece registrar o contrato de novo, nem sinalizar, trocar ou cancelar', () => {
		for (const etapa of ['CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE'] as const)
			expect(acoesDaNegociacao({ etapa, financiamento: { etapa: 'CONFORME' } })).toMatchObject({
				trocar: 'oculto',
				cancelar: 'oculto',
				sinalizarDocumentacao: 'oculto',
				aceitarSimulacao: 'oculto',
				registrarContrato: false,
				registrarEntrega: etapa === 'CONTRATO_ASSINADO',
			})
	})
})

describe('hub · a entrega do imóvel na B08 (task 12 do backlog)', () => {
	it('registrar a entrega só com o contrato assinado', () => {
		expect(acoesDaNegociacao({ ...base, etapa: 'CONTRATO_ASSINADO' }).registrarEntrega).toBe(true)
		for (const etapa of ['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO', 'IMOVEL_ENTREGUE', 'CANCELADA'] as const)
			expect(acoesDaNegociacao({ ...base, etapa }).registrarEntrega).toBe(false)
	})
})

describe('hub · painel do financiamento sem processo vivo (fase 1E-b)', () => {
	/** Sem processo na leitura (antes da sinalização, ou negociação cancelada), o painel diz onde a negociação está. */
	it('depois do contrato, a situação da negociação no lugar de "ainda não abriu"', () => {
		expect(textoSemProcesso('CONTRATO_ASSINADO')).toBe('Contrato assinado.')
		expect(textoSemProcesso('IMOVEL_ENTREGUE')).toBe('Imóvel entregue.')
		expect(textoSemProcesso('CANCELADA')).toBe('Negociação cancelada.')
	})
	it('antes do contrato, o processo ainda não foi aberto', () => {
		for (const etapa of ['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO'] as const)
			expect(textoSemProcesso(etapa)).toBe('O correspondente ainda não abriu o processo de financiamento.')
	})
})

/**
 * Task 66 (decisão 8 de 29/09): o corretor simula na carteira dele. O botão sai do que a API diz
 * (`acoes`), que usa a regra do `RegistrarSimulacao`: a tela não tem uma segunda regra.
 */
describe('hub · "Cadastrar simulação" na B08 (task 66)', () => {
	it('só quando a leitura da API oferece', () => {
		expect(
			acoesDaNegociacao({ ...base, financiamento: { etapa: 'SIMULACAO' }, acoes: ['CADASTRAR_SIMULACAO'] })
				.cadastrarSimulacao,
		).toBe(true)
		expect(
			acoesDaNegociacao({ ...base, financiamento: { etapa: 'SIMULACAO' }, acoes: [] }).cadastrarSimulacao,
		).toBe(false)
	})
	/** O site sobe antes da API: sem o campo, a API de antes não aceita o corretor, e o botão não aparece. */
	it('a leitura sem `acoes` (API de antes) não mostra o botão, mesmo com o processo em simulação', () => {
		expect(acoesDaNegociacao({ ...base, financiamento: { etapa: 'SIMULACAO' } }).cadastrarSimulacao).toBe(
			false,
		)
	})
})

/** Task 93 (reunião de 08/10): a negociação sem unidade não tem o que trocar; a API recusa (`NEGOCIACAO_SEM_UNIDADE`). */
describe('hub · B08 sem unidade', () => {
	it('sem unidade, o "Trocar unidade" some; com a unidade de antes, segue', () => {
		const semProcesso = { etapa: 'INICIADA' as const, financiamento: null }
		expect(acoesDaNegociacao({ ...semProcesso, comUnidade: false }).trocar).toBe('oculto')
		expect(acoesDaNegociacao({ ...semProcesso, comUnidade: true }).trocar).toBe('ligado')
		// a leitura que não diz (a do Gerente, a API de antes): como antes
		expect(acoesDaNegociacao(semProcesso).trocar).toBe('ligado')
	})
})
