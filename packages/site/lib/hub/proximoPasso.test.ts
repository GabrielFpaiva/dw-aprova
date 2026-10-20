import { describe, expect, it } from 'bun:test'
import { type LeituraParaProximoPasso, proximoPasso } from './proximoPasso'

const base: LeituraParaProximoPasso = {
	etapa: 'INICIADA',
	financiamento: null,
	documentacaoQueFalta: [],
}

/** Teste de 28/09: a B16 do corretor mostra o próximo passo no lugar do "Iniciar negociação". */
describe('proximoPasso', () => {
	it('sem negociação, abrir negociação', () => {
		expect(proximoPasso(null).tipo).toBe('ABRIR_NEGOCIACAO')
	})

	it('faltando documento obrigatório, anexar documentos', () => {
		expect(proximoPasso({ ...base, documentacaoQueFalta: ['RG_CPF'] })).toEqual({
			tipo: 'ANEXAR_DOCUMENTOS',
			faltam: ['RG_CPF'],
		})
	})

	it('com a documentação completa e sem processo, sinalizar', () => {
		expect(proximoPasso(base).tipo).toBe('SINALIZAR')
	})

	it('com correção pedida pelo correspondente, corrigir vem antes de tudo', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: {
				processoId: 'p',
				etapa: 'INCONFORME',
				inconformidade: { retornoId: 'r', texto: 'certidão vencida' },
			},
		})
		expect(passo).toEqual({ tipo: 'CORRIGIR', processoId: 'p', retornoId: 'r', texto: 'certidão vencida' })
	})

	it('documento devolvido no meio do financiamento, anexar de novo em vez de acompanhar', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: { processoId: 'p', etapa: 'EM_ANALISE', inconformidade: null },
			documentacaoQueFalta: ['COMPROVANTE_RENDA'],
		})
		expect(passo).toEqual({ tipo: 'ANEXAR_DOCUMENTOS', faltam: ['COMPROVANTE_RENDA'] })
	})

	/**
	 * Teste de 28/09: a simulação chegou antes dos contracheques e o card só pedia documento — o
	 * corretor não sabia que ela existia.
	 */
	it('simulação pronta com documento faltando, anexar avisando que a simulação chegou', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: { processoId: 'p', etapa: 'SIMULACAO', inconformidade: null },
			documentacaoQueFalta: ['CONTRACHEQUE'],
		})
		expect(passo).toEqual({ tipo: 'ANEXAR_DOCUMENTOS', faltam: ['CONTRACHEQUE'], simulacaoPronta: true })
	})

	it('simulação pronta, registrar o aceite do cliente', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: { processoId: 'p', etapa: 'SIMULACAO', inconformidade: null },
		})
		expect(passo).toEqual({ tipo: 'ACEITAR_SIMULACAO', processoId: 'p' })
	})

	it('em conformidade, registrar o contrato assinado', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: { processoId: 'p', etapa: 'CONFORME', inconformidade: null },
		})
		expect(passo).toEqual({ tipo: 'REGISTRAR_CONTRATO', processoId: 'p' })
	})

	it('com o correspondente trabalhando, só acompanhar', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: { processoId: 'p', etapa: 'EM_ANALISE', inconformidade: null },
		})
		expect(passo.tipo).toBe('ACOMPANHAR')
	})

	/**
	 * Anexo B, item 30: o documento da segunda leva devolvido não entra no que falta para sinalizar
	 * (só a primeira leva conta), e o card ficava em "Com o correspondente" com o processo parado.
	 */
	it('documento devolvido fora do que falta (segunda leva), reanexar em vez de acompanhar', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: { processoId: 'p', etapa: 'EM_ANALISE', inconformidade: null },
			pendencia: { texto: 'Extrato do FGTS: ilegível' },
		})
		expect(passo).toEqual({ tipo: 'REANEXAR', texto: 'Extrato do FGTS: ilegível' })
	})

	it('a correção do processo vem antes do documento devolvido', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: {
				processoId: 'p',
				etapa: 'INCONFORME',
				inconformidade: { retornoId: 'r', texto: 'certidão vencida' },
			},
			pendencia: { texto: 'Extrato do FGTS: ilegível' },
		})
		expect(passo.tipo).toBe('CORRIGIR')
	})

	/**
	 * Anexo B, item 29: sem renda, o card dizia "Faltam: RENDA, …" e o botão abria o anexo, não o
	 * "Declarar renda". A API põe `RENDA` na frente do que falta; é ela o primeiro passo.
	 */
	it('sem a renda declarada, declarar a renda antes de anexar', () => {
		expect(proximoPasso({ ...base, documentacaoQueFalta: ['RENDA', 'RG_CPF'] })).toEqual({
			tipo: 'DECLARAR_RENDA',
		})
	})

	it('com o processo aberto e a renda faltando, também declarar a renda', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: { processoId: 'p', etapa: 'EM_ANALISE', inconformidade: null },
			documentacaoQueFalta: ['RENDA'],
		})
		expect(passo).toEqual({ tipo: 'DECLARAR_RENDA' })
	})

	/**
	 * Review da task 105: na assinatura, o envio ao banco espera o estado civil e a segunda leva, que são do
	 * corretor, e o card dizia "Com o correspondente". A API os põe no que falta só nessa etapa.
	 */
	describe('na assinatura (task 105)', () => {
		const naAssinatura = (documentacaoQueFalta: string[], faltaSoASegundaLeva = true) =>
			proximoPasso({
				...base,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				financiamento: { processoId: 'p', etapa: 'AGUARDANDO_ASSINATURA', inconformidade: null },
				documentacaoQueFalta,
				faltaSoASegundaLeva,
			})

		it('sem o estado civil, declarar o estado civil antes de anexar', () => {
			expect(naAssinatura(['ESTADO_CIVIL', 'FGTS'])).toEqual({ tipo: 'DECLARAR_ESTADO_CIVIL' })
		})

		it('faltando a segunda leva, anexar dizendo que o envio espera por ela', () => {
			expect(naAssinatura(['CERTIDAO_NASCIMENTO', 'FGTS'])).toEqual({
				tipo: 'ANEXAR_DOCUMENTOS',
				faltam: ['CERTIDAO_NASCIMENTO', 'FGTS'],
				segundaLeva: true,
			})
		})

		/**
		 * Review do Codex na #297: a renda trocada depois da análise abre uma vaga na primeira leva, e o card dizia que
		 * o envio esperava a segunda. Quem diz se tudo o que falta é da segunda leva é a API (`faltaSoASegundaLeva`).
		 */
		it('faltando também da primeira leva, anexar sem dizer que é a segunda', () => {
			expect(naAssinatura(['EXTRATO_BANCARIO', 'CERTIDAO_NASCIMENTO'], false)).toEqual({
				tipo: 'ANEXAR_DOCUMENTOS',
				faltam: ['EXTRATO_BANCARIO', 'CERTIDAO_NASCIMENTO'],
			})
		})

		it('com tudo anexado, acompanhar', () => {
			expect(naAssinatura([], false)).toEqual({ tipo: 'ACOMPANHAR' })
		})
	})

	/**
	 * A API conta o que falta em qualquer etapa. Depois do contrato (ou cancelada), declarar a renda
	 * não destrava nada: o card não pode trocar o "Registrar entrega" pelo "Declarar renda".
	 */
	it('com o contrato assinado e a renda faltando, registrar a entrega', () => {
		const passo = proximoPasso({ ...base, etapa: 'CONTRATO_ASSINADO', documentacaoQueFalta: ['RENDA'] })
		expect(passo).toEqual({ tipo: 'REGISTRAR_ENTREGA' })
	})

	it('cancelada e sem a renda, só acompanhar', () => {
		const passo = proximoPasso({ ...base, etapa: 'CANCELADA', documentacaoQueFalta: ['RENDA', 'RG_CPF'] })
		expect(passo).toEqual({ tipo: 'ACOMPANHAR' })
	})

	/** Task 12 do backlog: depois do contrato, o que resta ao corretor é registrar a entrega. */
	it('com o contrato assinado, registrar a entrega do imóvel', () => {
		expect(proximoPasso({ ...base, etapa: 'CONTRATO_ASSINADO' })).toEqual({ tipo: 'REGISTRAR_ENTREGA' })
	})

	/**
	 * A ordem entre o reanexar e a entrega. Desde 29/09 o processo em conformidade segue na leitura
	 * depois do contrato (decisões da supertask, item 4): documento que falta ou devolvido que sobrou
	 * não tira do corretor o registro da entrega, com ou sem o financiamento na leitura.
	 */
	const conforme = { processoId: 'p-1', etapa: 'CONFORME', inconformidade: null }
	for (const financiamento of [null, conforme])
		it(`com o contrato assinado e um documento devolvido ou faltando, registrar a entrega (${financiamento ? 'com' : 'sem'} o processo)`, () => {
			expect(
				proximoPasso({
					...base,
					etapa: 'CONTRATO_ASSINADO',
					financiamento,
					pendencia: { texto: 'Extrato do FGTS: ilegível' },
				}),
			).toEqual({ tipo: 'REGISTRAR_ENTREGA' })
			expect(
				proximoPasso({ ...base, etapa: 'CONTRATO_ASSINADO', financiamento, documentacaoQueFalta: ['FGTS'] }),
			).toEqual({ tipo: 'REGISTRAR_ENTREGA' })
		})

	it('com o imóvel entregue, nem a renda nem o documento devolvido voltam a ser passo', () => {
		const passo = proximoPasso({
			...base,
			etapa: 'IMOVEL_ENTREGUE',
			documentacaoQueFalta: ['RENDA'],
			pendencia: { texto: 'Extrato do FGTS: ilegível' },
		})
		expect(passo).toEqual({ tipo: 'ENTREGUE' })
	})

	it('com o imóvel entregue, a negociação terminou: nada mais a registrar', () => {
		expect(proximoPasso({ ...base, etapa: 'IMOVEL_ENTREGUE' })).toEqual({ tipo: 'ENTREGUE' })
	})

	/**
	 * Review da #185: o crédito não aprovado encerra o processo, e o card caía no "Com o correspondente
	 * · está cuidando do financiamento" — de um processo que ninguém mais cuida. É um passo próprio, com
	 * o resultado, antes até do que falta anexar: é a conversa com o cliente que decide como seguir.
	 */
	describe('crédito não aprovado', () => {
		const naoAprovado = (
			credito: { resultado: string; condicao: string | null } | null,
			extra: Partial<LeituraParaProximoPasso> = {},
		): LeituraParaProximoPasso => ({
			...base,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			financiamento: { processoId: 'p', etapa: 'CREDITO_NAO_APROVADO', inconformidade: null, credito },
			...extra,
		})
		it('diz o resultado e a condição, no lugar de acompanhar', () => {
			expect(
				proximoPasso(naoAprovado({ resultado: 'CONDICIONADO', condicao: 'Entrada de R$ 20 mil' })),
			).toEqual({
				tipo: 'CREDITO_NAO_APROVADO',
				resultado: 'CONDICIONADO',
				condicao: 'Entrada de R$ 20 mil',
			})
		})
		it('vem antes do que falta anexar e da pendência', () => {
			expect(
				proximoPasso(
					naoAprovado(
						{ resultado: 'RECUSADO', condicao: null },
						{ documentacaoQueFalta: ['CONTRACHEQUE'], pendencia: { texto: 'RG: ilegível' } },
					),
				).tipo,
			).toBe('CREDITO_NAO_APROVADO')
		})
		it('sem o crédito na leitura, ainda assim não é acompanhar', () => {
			expect(proximoPasso(naoAprovado(null))).toEqual({
				tipo: 'CREDITO_NAO_APROVADO',
				resultado: null,
				condicao: null,
			})
		})
	})
})
