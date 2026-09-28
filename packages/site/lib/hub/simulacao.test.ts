import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	CAMPOS_DA_SIMULACAO,
	corpoDoFormulario,
	entregarArquivo,
	erroDoCampo,
	formularioDaLeitura,
	formularioVazio,
	mensagemDoErroDoPdf,
	nomeDoPdfDaSimulacao,
	PERGUNTAS_DA_SIMULACAO,
	rotuloDoCampo,
	simulacaoPronta,
} from './simulacao'

/** O que `POST /processos-caixa/:id/simulacoes/pdf/leitura` devolveu, com dois campos faltando. */
const leitura = {
	valorAvaliacao: '185000.00',
	valorUnidade: '180000.00',
	valorFinanciado: '145000.50',
	entrada: '10000.00',
	subsidio: '30000.00',
	cotaMaximaPct: '80.00',
	comprometimentoRendaPct: '24.29',
	prazoMeses: 420,
	prazoMaximoMeses: 420,
	carenciaMeses: 0,
	sistemaAmortizacao: 'PRICE / TR',
	seguradora: 'CAIXA SEGURADORA',
	tipoPagamento: 'Débito em conta',
	parcelaEstimada: '849.31',
	jurosNominais: 'TR + 4.0000% a.a.',
	jurosEfetivos: 'TR + 4.0742% a.a.',
	descontoJurosPct: null,
	tipoPessoa: 'Física',
	tipoFinanciamento: 'Aquisição de imóvel novo',
	cidade: 'JOAO PESSOA - PB',
	rendaConsiderada: '3500.00',
	prazoConstrucaoMeses: null,
	dataSimulacao: '2026-09-20',
	proponentes: [{ nascimento: '1990-03-15', renda: '2100.00', participacaoPct: '60.00' }],
	perguntas: {
		fgtsTresAnos: true,
		subsidioAnterior: false,
		relacionamentoCaixa: true,
		servidorPublico: false,
		creditoSalarioOuPrevidencia: false,
		maisDeUmComprador: true,
	},
}

describe('hub · C04 · a leitura vira formulário', () => {
	it('escreve os valores como a pessoa lê, e marca o que veio do PDF', () => {
		const { formulario, doPdf } = formularioDaLeitura(leitura)
		expect(formulario.valorAvaliacao).toBe('R$ 185.000')
		expect(formulario.valorFinanciado).toBe('R$ 145.000,50')
		expect(formulario.comprometimentoRendaPct).toBe('24,29')
		expect(formulario.prazoMeses).toBe('420')
		expect(formulario.carenciaMeses).toBe('0')
		expect(formulario.dataSimulacao).toBe('20/09/2026')
		expect(formulario.proponentes).toEqual([
			{ nascimento: '15/03/1990', renda: 'R$ 2.100', participacao: '60' },
		])
		expect(formulario.perguntas.maisDeUmComprador).toBe(true)
		expect(doPdf.has('valorAvaliacao')).toBe(true)
		expect(doPdf.has('descontoJurosPct')).toBe(true)
	})
	it('o que não foi achado fica vazio e sem a marca "do PDF"', () => {
		const { formulario, doPdf } = formularioDaLeitura(leitura)
		expect(formulario.itemProduto).toBe('')
		expect(doPdf.has('itemProduto')).toBe(false)
		expect(formulario.perguntas.loteAlienado).toBeNull()
	})
	it('as sete perguntas e os campos da seção, sem o FGTS', () => {
		expect(PERGUNTAS_DA_SIMULACAO).toHaveLength(7)
		expect(CAMPOS_DA_SIMULACAO.map(c => c.campo)).not.toContain('fgts')
		expect(CAMPOS_DA_SIMULACAO).toHaveLength(24)
	})
})

describe('hub · C04 · o formulário vira o corpo da API', () => {
	const completo = () => {
		const { formulario } = formularioDaLeitura({
			...leitura,
			itemProduto: 'NPMCMV - Imóvel Novo Individual',
			perguntas: { ...leitura.perguntas, loteAlienado: false },
		})
		return formulario
	}
	it('converte dinheiro, percentual, meses, data e opcionais vazios', () => {
		const f = { ...completo(), comprometimentoRendaPct: '29,87%', seguradora: '  ', descontoJurosPct: '' }
		const r = corpoDoFormulario(f, 'simulacao/p/a.pdf')
		if ('erros' in r) throw new Error(JSON.stringify(r.erros))
		expect(r.corpo).toMatchObject({
			pdf: 'simulacao/p/a.pdf',
			valorAvaliacao: '185000.00',
			valorFinanciado: '145000.50',
			comprometimentoRendaPct: '29.87',
			prazoMeses: 420,
			seguradora: null,
			descontoJurosPct: null,
			prazoConstrucaoMeses: null,
			dataSimulacao: '2026-09-20',
			proponentes: [{ nascimento: '1990-03-15', renda: '2100.00', participacaoPct: '60.00' }],
		})
	})
	it('obrigatório vazio e formato errado viram erro no próprio campo', () => {
		const r = corpoDoFormulario(
			{ ...completo(), itemProduto: '', dataSimulacao: '31/02/2026', cotaMaximaPct: '120' },
			'k',
		)
		expect('erros' in r && r.erros).toEqual({
			itemProduto: 'Preencha este campo.',
			dataSimulacao: 'Data como "20/09/2026".',
			cotaMaximaPct: 'Percentual entre 0 e 100, como "29,87".',
		})
	})
	it('pergunta sem resposta, proponente pela metade e nenhum proponente', () => {
		const f = completo()
		const semResposta = corpoDoFormulario({ ...f, perguntas: { ...f.perguntas, servidorPublico: null } }, 'k')
		expect('erros' in semResposta && semResposta.erros).toEqual({
			'perguntas.servidorPublico': 'Responda sim ou não.',
		})
		const metade = corpoDoFormulario(
			{ ...f, proponentes: [...f.proponentes, { nascimento: '01/01/1990', renda: '', participacao: '40' }] },
			'k',
		)
		expect('erros' in metade && metade.erros).toEqual({ 'proponentes.1.renda': 'Preencha este campo.' })
		const nenhum = corpoDoFormulario({ ...f, proponentes: [] }, 'k')
		expect('erros' in nenhum && nenhum.erros).toEqual({ proponentes: 'Adicione pelo menos um proponente.' })
	})
	it('o formulário vazio não passa', () =>
		expect('erros' in corpoDoFormulario(formularioVazio(), 'k')).toBe(true))
})

describe('hub · C04 · erros da API', () => {
	it('SIMULACAO_INVALIDA com o campo vira erro nele', () =>
		expect(erroDoCampo(new ErroDaApi(422, 'SIMULACAO_INVALIDA', { campo: 'proponentes.1.renda' }))).toEqual({
			campo: 'proponentes.1.renda',
			mensagem: 'O simulador não aceita este valor. Confira.',
		}))
	it('outro erro não é de campo', () => expect(erroDoCampo(new ErroDaApi(409, 'PDF_JA_USADO'))).toBeNull())
	it('os erros do PDF, em português', () => {
		expect(mensagemDoErroDoPdf(new ErroDaApi(422, 'PDF_NAO_RECONHECIDO'))).toBe(
			'Este PDF não é a simulação do simulador do banco.',
		)
		expect(mensagemDoErroDoPdf(new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE', { limiteMb: '10' }))).toBe(
			'O arquivo passa do limite de 10 MB.',
		)
		expect(mensagemDoErroDoPdf(new Error('rede'))).toBe('Não foi possível ler o PDF. Tente de novo.')
	})
})

describe('hub · C04 · o que faltou na leitura', () => {
	it('diz o rótulo da tela, não a chave da API', () => {
		expect(rotuloDoCampo('valorAvaliacao')).toBe('Valor de avaliação')
		expect(rotuloDoCampo('proponentes')).toBe('Proponentes')
		expect(rotuloDoCampo('perguntas.servidorPublico')).toBe('Algum dos participantes é servidor público?')
	})
})

describe('hub · B08 · simulação pronta', () => {
	const simulacao = {
		id: 's',
		registradaEm: new Date('2026-09-24T12:00:00Z'),
		dataSimulacao: '2026-09-20',
		temPdf: true,
	}
	it('processo em simulação com simulação vigente: pronta', () =>
		expect(simulacaoPronta({ etapa: 'SIMULACAO', simulacao })).toBe(true))
	it('sem simulação, ou depois do envio à Caixa, não', () => {
		expect(simulacaoPronta({ etapa: 'SIMULACAO', simulacao: null })).toBe(false)
		expect(simulacaoPronta({ etapa: 'DOCUMENTACAO_ENVIADA', simulacao })).toBe(false)
	})
	/**
	 * Review do PR #78: o nome é o mesmo que a API dá (`BaixarPdfDaSimulacao`) — o dia em que a Caixa
	 * simulou, não o dia em que foi lançada no Hub. Nunca o nome do cliente.
	 */
	it('o arquivo baixado leva o dia da simulação, como a API', () =>
		expect(nomeDoPdfDaSimulacao(simulacao)).toBe('simulacao-2026-09-20.pdf'))
	it('simulação sem data do PDF: o dia do registro, como a API', () =>
		expect(nomeDoPdfDaSimulacao({ ...simulacao, dataSimulacao: null })).toBe('simulacao-2026-09-24.pdf'))
})

describe('hub · C04 · o input de arquivo', () => {
	/** Revisão da branch: sem limpar o valor, escolher o mesmo PDF de novo não dispara `change`. */
	it('entrega o arquivo e limpa o valor, para a nova tentativa com o mesmo PDF disparar de novo', () => {
		const arquivo = new File(['%PDF-'], 'simulacao.pdf', { type: 'application/pdf' })
		const input = { files: [arquivo] as unknown as FileList, value: 'C:\\fakepath\\simulacao.pdf' }
		const recebidos: File[] = []
		entregarArquivo(input, a => recebidos.push(a))
		expect(recebidos).toEqual([arquivo])
		expect(input.value).toBe('')
	})
	it('sem arquivo, não chama ninguém', () => {
		const recebidos: File[] = []
		entregarArquivo({ files: null, value: '' }, a => recebidos.push(a))
		expect(recebidos).toEqual([])
	})
})
