import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	CAMPOS_DA_SIMULACAO,
	caminhoDaSimulacao,
	corpoDoFormulario,
	entregarArquivo,
	erroDoCampo,
	formularioDaLeitura,
	formularioVazio,
	mensagemDoErroAoSalvar,
	mensagemDoErroDoPdf,
	nomeDoPdfDaSimulacao,
	obrigatoriosQueFaltaram,
	PERGUNTAS_DA_SIMULACAO,
	rotuloDoCampo,
	simulacaoPronta,
	voltaDaSimulacaoDoCorretor,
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
		})
	})
	it('obrigatório vazio e formato errado viram erro no próprio campo', () => {
		const r = corpoDoFormulario(
			{ ...completo(), valorFinanciado: '', dataSimulacao: '31/02/2026', cotaMaximaPct: '120' },
			'k',
		)
		expect('erros' in r && r.erros).toEqual({
			valorFinanciado: 'Preencha este campo.',
			dataSimulacao: 'Data como "20/09/2026".',
			cotaMaximaPct: 'Percentual entre 0 e 100, como "29,87".',
		})
	})
	it('pergunta sem resposta vai como null, sem erro', () => {
		const f = completo()
		const r = corpoDoFormulario({ ...f, perguntas: { ...f.perguntas, servidorPublico: null } }, 'k')
		expect('corpo' in r && (r.corpo.perguntas as Record<string, unknown>).servidorPublico).toBeNull()
	})
	it('os oito campos do PDF vazios vão como null; sem valor de base, não salva', () => {
		const oito = [
			'valorAvaliacao',
			'cotaMaximaPct',
			'comprometimentoRendaPct',
			'sistemaAmortizacao',
			'jurosNominais',
			'jurosEfetivos',
			'itemProduto',
			'dataSimulacao',
		] as const
		const vazios = { ...completo(), ...Object.fromEntries(oito.map(c => [c, ''])) }
		const r = corpoDoFormulario(vazios, 'k')
		if ('erros' in r) throw new Error(JSON.stringify(r.erros))
		for (const c of oito) expect(r.corpo[c]).toBeNull()

		const semBase = corpoDoFormulario({ ...completo(), valorFinanciado: '' }, 'k')
		expect('erros' in semBase && semBase.erros).toEqual({ valorFinanciado: 'Preencha este campo.' })
	})
	it('o formulário vazio não passa', () =>
		expect('erros' in corpoDoFormulario(formularioVazio(), 'k')).toBe(true))
})

describe('hub · C04 · o que faltou na leitura do PDF', () => {
	/** Spec 2026-09-28-simulacao-campos-opcionais: só o que é obrigatório vira pedido de preencher. */
	it('só os obrigatórios que o PDF não trouxe são cobrados; opcional e pergunta, não', () =>
		expect(
			obrigatoriosQueFaltaram([
				'valorAvaliacao',
				'valorFinanciado',
				'perguntas.servidorPublico',
				'seguradora',
			]),
		).toEqual(['valorFinanciado']))
})

describe('hub · C04 · erros da API', () => {
	it('SIMULACAO_INVALIDA com o campo vira erro nele', () =>
		expect(erroDoCampo(new ErroDaApi(422, 'SIMULACAO_INVALIDA', { campo: 'cotaMaximaPct' }))).toEqual({
			campo: 'cotaMaximaPct',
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
	/** Simulação nova só antes do aceite (decisões da supertask de 29/09, item 1): tentar de novo não resolve. */
	it('processo que já passou da simulação diz por quê, e não pede para tentar de novo', () => {
		expect(mensagemDoErroDoPdf(new ErroDaApi(409, 'TRANSICAO_DE_PROCESSO_INVALIDA'))).toBe(
			'O processo não está mais na simulação: depois do aceite do cliente não entra simulação nova.',
		)
	})
})

describe('hub · C04 · o que faltou na leitura', () => {
	it('diz o rótulo da tela, não a chave da API', () => {
		expect(rotuloDoCampo('valorAvaliacao')).toBe('Valor de avaliação')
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

/** Anexo B, P2 do A5: o processo que mudou de etapa aparecia como "Confira os valores". */
describe('hub · C04 · erro ao salvar a simulação', () => {
	it('processo fora da simulação não manda conferir os valores', () => {
		expect(mensagemDoErroAoSalvar(new ErroDaApi(409, 'TRANSICAO_DE_PROCESSO_INVALIDA'))).toBe(
			'O processo não está mais na simulação. Volte ao processo e confira a etapa.',
		)
		expect(mensagemDoErroAoSalvar(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA'))).toBe(
			'A negociação deste processo foi encerrada: não há mais o que registrar nele.',
		)
	})
	/** A26: o PDF anexado na C04 sumiu do Hub ou deixou de servir; salvar de novo não resolve. */
	it('o PDF que sumiu ou não serve pede para anexar de novo', () => {
		expect(mensagemDoErroAoSalvar(new ErroDaApi(409, 'PDF_NAO_ENVIADO'))).toBe(
			'O PDF da simulação não está mais no Hub. Anexe o PDF de novo antes de salvar.',
		)
		expect(mensagemDoErroAoSalvar(new ErroDaApi(422, 'PDF_INVALIDO'))).toBe(
			'O PDF anexado não serve mais. Anexe o PDF da simulação de novo.',
		)
	})
	it('o resto continua pedindo para conferir os valores', () => {
		expect(mensagemDoErroAoSalvar(new ErroDaApi(500, null))).toBe(
			'Não foi possível salvar. Confira os valores e tente de novo.',
		)
		expect(mensagemDoErroAoSalvar(new Error('rede'))).toBe(
			'Não foi possível salvar. Confira os valores e tente de novo.',
		)
	})
})

/** Task 66: o corretor não tem Financiamentos no menu nem a C02; a volta dele é a negociação. */
describe('hub · C04 · erro ao salvar, pelo corretor', () => {
	it('não manda à lista de financiamentos nem ao processo, que ele não abre', () => {
		expect(mensagemDoErroAoSalvar(new ErroDaApi(404, 'PROCESSO_NAO_ENCONTRADO'), 'CORRETOR')).toBe(
			'Este processo não é mais da sua carteira. Volte para os clientes.',
		)
		expect(mensagemDoErroAoSalvar(new ErroDaApi(409, 'TRANSICAO_DE_PROCESSO_INVALIDA'), 'CORRETOR')).toBe(
			'O processo não está mais na simulação. Volte à negociação e confira a etapa.',
		)
	})
	it('o que não fala de lugar é o mesmo do correspondente', () => {
		expect(mensagemDoErroAoSalvar(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA'), 'CORRETOR')).toBe(
			mensagemDoErroAoSalvar(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA')),
		)
		expect(mensagemDoErroAoSalvar(new ErroDaApi(404, 'PROCESSO_NAO_ENCONTRADO'))).toBe(
			'Este processo não está mais com você. Volte para a lista de financiamentos.',
		)
	})
})

/**
 * Review da task 66: o processo que saiu da carteira (404) ou a negociação encerrada (409) no anexo
 * caíam no "Tente de novo", e tentar de novo nunca dá certo. O texto é o do "Salvar", de cada papel.
 */
describe('hub · C04 · erro no anexo que não se resolve tentando de novo', () => {
	const pdf = (codigo: string, status: number, pelo?: 'CORRESPONDENTE' | 'CORRETOR') =>
		mensagemDoErroDoPdf(new ErroDaApi(status, codigo), pelo)

	it('processo que não está mais com o correspondente', () => {
		expect(pdf('PROCESSO_NAO_ENCONTRADO', 404)).toBe(
			'Este processo não está mais com você. Volte para a lista de financiamentos.',
		)
		expect(pdf('PROCESSO_NAO_ENCONTRADO', 404, 'CORRESPONDENTE')).toBe(pdf('PROCESSO_NAO_ENCONTRADO', 404))
	})
	it('processo que não é mais da carteira do corretor', () => {
		expect(pdf('PROCESSO_NAO_ENCONTRADO', 404, 'CORRETOR')).toBe(
			'Este processo não é mais da sua carteira. Volte para os clientes.',
		)
	})
	it('negociação encerrada, pelo correspondente', () => {
		expect(pdf('NEGOCIACAO_ENCERRADA', 409)).toBe(
			'A negociação deste processo foi encerrada: não há mais o que registrar nele.',
		)
	})
	it('negociação encerrada, pelo corretor', () => {
		expect(pdf('NEGOCIACAO_ENCERRADA', 409, 'CORRETOR')).toBe(
			'A negociação deste processo foi encerrada: não há mais o que registrar nele.',
		)
	})
	it('o que se resolve tentando de novo continua mandando tentar', () => {
		expect(pdf('PDF_NAO_ENVIADO', 409, 'CORRETOR')).toBe('O envio do arquivo não terminou. Tente de novo.')
	})
})

/**
 * Review da task 66: o corretor abre a C04 também da B16 (abas Negociação e Financiamento do
 * cliente), e volta para lá. A volta vem na URL: só vale destino do corretor dentro do Hub, senão é
 * redirecionamento aberto.
 */
describe('hub · C04 · para onde o corretor volta', () => {
	const NEG = '00000000-0000-4000-8000-0000000000a6'
	const CLI = '00000000-0000-4000-8000-0000000000c6'

	it('o caminho da C04 leva a volta, codificada; sem ela, só o processo', () => {
		expect(caminhoDaSimulacao('p1')).toBe('/dwhub/financiamentos/p1/simulacao')
		expect(caminhoDaSimulacao('p1', `/dwhub/clientes/${CLI}`)).toBe(
			`/dwhub/financiamentos/p1/simulacao?volta=%2Fdwhub%2Fclientes%2F${CLI}`,
		)
	})
	it('sem volta, a B08 da negociação', () => {
		expect(voltaDaSimulacaoDoCorretor(null, NEG)).toBe(`/dwhub/negociacoes/${NEG}`)
		expect(voltaDaSimulacaoDoCorretor('', NEG)).toBe(`/dwhub/negociacoes/${NEG}`)
	})
	it('aceita o cliente (B16) e a negociação (B08)', () => {
		expect(voltaDaSimulacaoDoCorretor(`/dwhub/clientes/${CLI}`, NEG)).toBe(`/dwhub/clientes/${CLI}`)
		expect(voltaDaSimulacaoDoCorretor(`/dwhub/negociacoes/${NEG}`, NEG)).toBe(`/dwhub/negociacoes/${NEG}`)
	})
	it('recusa o que não é destino do corretor no Hub, e cai na B08', () => {
		for (const volta of [
			'https://evil.example/dwhub/clientes/x',
			'//evil.example/dwhub/clientes/x',
			'/\\evil.example',
			'javascript:alert(1)',
			'/dwhub/equipe',
			'/dwhub/financiamentos/p1',
			'/dwhub/clientes/../equipe',
			`/dwhub/clientes/${CLI}?x=1`,
			`/dwhub/clientes/${CLI}/documentos`,
			'/login',
		])
			expect({ volta, destino: voltaDaSimulacaoDoCorretor(volta, NEG) }).toEqual({
				volta,
				destino: `/dwhub/negociacoes/${NEG}`,
			})
	})
})
