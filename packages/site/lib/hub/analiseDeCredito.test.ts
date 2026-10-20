import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	avisoDaAnalise,
	CONDICAO_DO_CREDITO,
	conferirAnaliseDeCredito,
	DESCRICAO_DA_ANALISE,
	detalheDoCreditoNaoAprovado,
	enviarAnaliseDeCredito,
	mensagemDoErroDaAnalise,
	nomeDoPrint,
	OPCOES_DO_CREDITO,
	problemaDoPrint,
	resumoDoCredito,
	TIPOS_DO_PRINT,
} from './analiseDeCredito'
import { ErroDaApi } from './api'

const API = join(import.meta.dir, '..', '..', '..', 'api', 'src')

describe('análise de crédito (task 65)', () => {
	/** A regra da tela e a da API são uma só: o teste lê a entidade e o enum da API. */
	it('o tamanho da condição é o da entidade ProcessoCaixa da API', () => {
		const fonte = readFileSync(join(API, 'financiamento', 'entities', 'ProcessoCaixa.ts'), 'utf-8')
		const [, minimo, maximo] = fonte.match(/CONDICAO_DO_CREDITO = \{ minimo: (\d+), maximo: (\d+) \}/) ?? []
		expect([Number(minimo), Number(maximo)]).toEqual([CONDICAO_DO_CREDITO.minimo, CONDICAO_DO_CREDITO.maximo])
	})

	it('as opções são os resultados da API, na mesma ordem', () => {
		const fonte = readFileSync(join(API, 'financiamento', 'enums', 'index.ts'), 'utf-8')
		const bloco = fonte.match(/export enum ResultadoAnaliseCredito \{([^}]*)\}/)?.[1] ?? ''
		const daApi = [...bloco.matchAll(/(\w+) = '/g)].map(m => m[1])
		expect(OPCOES_DO_CREDITO.map(o => o.valor)).toEqual(daApi as never)
	})

	it('sem resultado não registra', () => {
		expect(conferirAnaliseDeCredito('', '')).toEqual({ erro: 'Escolha o resultado da análise.' })
	})

	it('aprovado e recusado vão sem condição, mesmo com o campo preenchido de antes', () => {
		expect(conferirAnaliseDeCredito('APROVADO_30', 'sobrou')).toEqual({ corpo: { resultado: 'APROVADO_30' } })
		expect(conferirAnaliseDeCredito('RECUSADO', '')).toEqual({ corpo: { resultado: 'RECUSADO' } })
	})

	it('condicionado pede a condição, aparada, até o limite contado em pontos de código', () => {
		expect(conferirAnaliseDeCredito('CONDICIONADO', '  ')).toEqual({ erro: 'Escreva a condição do crédito.' })
		expect(conferirAnaliseDeCredito('CONDICIONADO', '  Entrada de R$ 20 mil ')).toEqual({
			corpo: { resultado: 'CONDICIONADO', condicao: 'Entrada de R$ 20 mil' },
		})
		expect('corpo' in conferirAnaliseDeCredito('CONDICIONADO', '👍'.repeat(CONDICAO_DO_CREDITO.maximo))).toBe(
			true,
		)
		expect(conferirAnaliseDeCredito('CONDICIONADO', 'x'.repeat(CONDICAO_DO_CREDITO.maximo + 1))).toEqual({
			erro: `Use até ${CONDICAO_DO_CREDITO.maximo} caracteres (tem ${CONDICAO_DO_CREDITO.maximo + 1}).`,
		})
	})

	it('o resumo diz o resultado, a condição, o dia e quem registrou', () => {
		const em = new Date('2026-09-28T15:00:00-03:00')
		expect(resumoDoCredito({ resultado: 'APROVADO_25', condicao: null, em, por: 'Rodrigo Caldas' })).toBe(
			'Aprovado · 25% do imóvel · 28/09 · Rodrigo Caldas',
		)
		expect(
			resumoDoCredito(
				{ resultado: 'CONDICIONADO', condicao: 'Entrada de R$ 20 mil', em, por: 'Rodrigo' },
				false,
			),
		).toBe('Condicionado · Entrada de R$ 20 mil')
	})

	it('o aviso diz se o processo segue ou encerrou', () => {
		expect(avisoDaAnalise('APROVADO_30')).toContain('simulação')
		expect(avisoDaAnalise('RECUSADO')).toContain('encerrado')
	})

	it('os erros da API têm texto próprio; o resto é genérico', () => {
		expect(mensagemDoErroDaAnalise(new ErroDaApi(422, 'TRANSICAO_DE_PROCESSO_INVALIDA'))).toContain(
			'já foi registrada',
		)
		expect(mensagemDoErroDaAnalise(new ErroDaApi(422, 'ANALISE_DE_CREDITO_INVALIDA'))).toContain('condição')
		expect(mensagemDoErroDaAnalise(new ErroDaApi(500, 'X'))).toContain('Tente de novo')
	})

	/**
	 * Task 105: a análise espera a primeira leva aprovada. A mensagem serve à C02 e ao Gerente (A06), e
	 * quem aprova é sempre o correspondente. Os três caíam no "Tente de novo".
	 */
	it('as recusas da primeira leva dizem o que falta, e não pedem outra tentativa', () => {
		expect(mensagemDoErroDaAnalise(new ErroDaApi(409, 'DOCUMENTOS_NAO_APROVADOS'))).toBe(
			'Os documentos da primeira leva ainda não foram aprovados pelo correspondente. Veja a aba Documentos.',
		)
		expect(mensagemDoErroDaAnalise(new ErroDaApi(409, 'DOCUMENTACAO_INCOMPLETA'))).toBe(
			'Ainda faltam documentos da primeira leva. O corretor anexa na tela do cliente.',
		)
		expect(mensagemDoErroDaAnalise(new ErroDaApi(409, 'RENDA_NAO_DECLARADA'))).toBe(
			'A renda do cliente não foi declarada. O corretor declara em Documentos do cliente.',
		)
	})

	/** Review da #185: o Gerente alcança todo processo, e "não está mais com você" não é dele. */
	it('o processo sumido, para o Gerente, é neutro', () => {
		const sumiu = new ErroDaApi(404, 'PROCESSO_NAO_ENCONTRADO')
		expect(mensagemDoErroDaAnalise(sumiu)).toBe('Este processo não está mais com você.')
		expect(mensagemDoErroDaAnalise(sumiu, true)).toBe(
			'Este processo não foi encontrado. A tela foi atualizada.',
		)
		expect(mensagemDoErroDaAnalise(new ErroDaApi(422, 'TRANSICAO_DE_PROCESSO_INVALIDA'), true)).toContain(
			'já foi registrada',
		)
	})

	it('o próximo passo do não aprovado diz o resultado, a condição e a saída pela negociação', () => {
		expect(detalheDoCreditoNaoAprovado('CONDICIONADO', 'Entrada de R$ 20 mil.')).toBe(
			'Condicionado: Entrada de R$ 20 mil. Sinalize a documentação para um processo novo quando o cliente quiser seguir, com a unidade que estiver na negociação. Se ele desistir, cancele a negociação.',
		)
		expect(detalheDoCreditoNaoAprovado('RECUSADO', null)).toStartWith('Recusado. Sinalize')
		expect(detalheDoCreditoNaoAprovado(null, null)).toStartWith('Sinalize')
	})

	/** Review da #185: a troca de unidade mantém a negociação, e o card segue no não aprovado depois dela. */
	it('o próximo passo do não aprovado não manda trocar de unidade quem pode ter acabado de trocar', () => {
		for (const resultado of ['RECUSADO', 'CONDICIONADO', null]) {
			expect(detalheDoCreditoNaoAprovado(resultado, null).toLowerCase()).not.toContain('trocar de unidade')
		}
	})
})

/**
 * Task 96 (reunião de 08/10): o print e a descrição da análise, em qualquer resultado e opcionais. A
 * tela confere o que a API vai conferir, para não mandar o que já se sabe que vai falhar.
 */
describe('análise de crédito · print e descrição (task 96)', () => {
	it('o tamanho da descrição e os tipos do print são os da entidade ProcessoCaixa da API', () => {
		const fonte = readFileSync(join(API, 'financiamento', 'entities', 'ProcessoCaixa.ts'), 'utf-8')
		const [, maximo] = fonte.match(/DESCRICAO_DA_ANALISE = \{ maximo: (\d+) \}/) ?? []
		expect(Number(maximo)).toBe(DESCRICAO_DA_ANALISE.maximo)
		const tipos = [
			...(fonte.match(/TIPOS_DO_PRINT[^{]*\{([^}]*)\}/)?.[1] ?? '').matchAll(/'([a-z/]+)':/g),
		].map(m => m[1])
		expect(tipos).toEqual([...TIPOS_DO_PRINT])
	})

	it('a descrição vai aparada, em qualquer resultado; só de espaços não vai', () => {
		expect(conferirAnaliseDeCredito('APROVADO_30', '', '  print do banco  ')).toEqual({
			corpo: { resultado: 'APROVADO_30', descricao: 'print do banco' },
		})
		expect(conferirAnaliseDeCredito('RECUSADO', '', '   ')).toEqual({ corpo: { resultado: 'RECUSADO' } })
		expect(conferirAnaliseDeCredito('CONDICIONADO', 'entrada', 'ver print')).toEqual({
			corpo: { resultado: 'CONDICIONADO', condicao: 'entrada', descricao: 'ver print' },
		})
	})

	it('descrição acima do limite não vai', () => {
		expect(conferirAnaliseDeCredito('APROVADO_25', '', 'x'.repeat(DESCRICAO_DA_ANALISE.maximo + 1))).toEqual({
			erro: `Use até ${DESCRICAO_DA_ANALISE.maximo} caracteres na descrição (tem ${DESCRICAO_DA_ANALISE.maximo + 1}).`,
		})
	})

	it('o print aceita imagem e PDF, até o limite da G05', () => {
		const arquivo = (nome: string, type: string, tamanho = 10) =>
			new File([new Uint8Array(tamanho)], nome, { type })
		expect(problemaDoPrint(arquivo('print.png', 'image/png'), 10)).toBeNull()
		expect(problemaDoPrint(arquivo('foto.jpg', 'image/jpeg'), 10)).toBeNull()
		expect(problemaDoPrint(arquivo('print.pdf', 'application/pdf'), 10)).toBeNull()
		expect(problemaDoPrint(arquivo('pagina.html', 'text/html'), 10)).toBe('PRINT_INVALIDO')
		expect(problemaDoPrint(arquivo('grande.png', 'image/png', 2 * 1024 * 1024), 1)).toBe(
			'ARQUIVO_ACIMA_DO_LIMITE',
		)
	})

	/**
	 * Review da #220 (Codex): o arquivo vazio passava aqui e a API o recusava na entrada do passo 1
	 * (`tamanhoBytes` positivo), com o texto genérico. Agora a tela recusa antes, com o texto do print.
	 */
	it('o print vazio é recusado antes de pedir a URL', () => {
		const vazio = new File([], 'print.png', { type: 'image/png' })
		expect(problemaDoPrint(vazio, 10)).toBe('PRINT_INVALIDO')
		expect(mensagemDoErroDaAnalise(new ErroDaApi(422, 'PRINT_INVALIDO'))).toContain('vazio')
	})

	it('os erros do print têm texto próprio', () => {
		for (const codigo of ['PRINT_INVALIDO', 'PRINT_NAO_ENVIADO', 'ARQUIVO_ACIMA_DO_LIMITE'])
			expect(mensagemDoErroDaAnalise(new ErroDaApi(422, codigo))).not.toBe(
				'Não foi possível registrar a análise. Tente de novo.',
			)
	})

	it('o resumo leva a descrição só onde há espaço para ela: no painel, não na linha', () => {
		const c = {
			resultado: 'APROVADO_30' as const,
			condicao: null,
			em: new Date('2026-10-08T12:00:00Z'),
			por: 'Rodrigo',
			descricao: 'Print do sistema do banco',
			temPrint: true,
		}
		expect(resumoDoCredito(c)).not.toContain('Print do sistema')
	})
})

describe('análise de crédito · o envio com o print (task 96)', () => {
	const corpo = { resultado: 'APROVADO_30' as const, descricao: 'ver print' }

	it('sem print, uma chamada só, com o corpo', async () => {
		const chamadas: [string, unknown][] = []
		await enviarAnaliseDeCredito('p1', corpo, null, {
			chamarApi: async (caminho, init) => {
				chamadas.push([caminho, init?.corpo])
				return {} as never
			},
			subir: async () => new Response(null, { status: 200 }),
		})
		expect(chamadas).toEqual([['/processos-caixa/p1/analise-de-credito', corpo]])
	})

	it('com print: a URL de envio, o arquivo no storage, e o registro com a chave', async () => {
		const chamadas: [string, unknown][] = []
		const subidas: [string, string | null][] = []
		const print = new File([new Uint8Array(4)], 'print.png', { type: 'image/png' })
		await enviarAnaliseDeCredito('p1', corpo, print, {
			chamarApi: async (caminho, init) => {
				chamadas.push([caminho, init?.corpo])
				return (caminho.endsWith('/envio') ? { chave: 'analise/p1/a.png', url: 'https://up' } : {}) as never
			},
			subir: async (url, init) => {
				subidas.push([url, new Headers(init.headers).get('Content-Type')])
				return new Response(null, { status: 200 })
			},
		})
		expect(chamadas).toEqual([
			['/processos-caixa/p1/analise-de-credito/print/envio', { contentType: 'image/png', tamanhoBytes: 4 }],
			['/processos-caixa/p1/analise-de-credito', { ...corpo, print: { chave: 'analise/p1/a.png' } }],
		])
		expect(subidas).toEqual([['https://up', 'image/png']])
	})

	it('o storage recusou: não registra, e o erro é o do print não enviado', async () => {
		const chamadas: string[] = []
		const print = new File([new Uint8Array(4)], 'print.png', { type: 'image/png' })
		const erro = await enviarAnaliseDeCredito('p1', corpo, print, {
			chamarApi: async caminho => {
				chamadas.push(caminho)
				return { chave: 'analise/p1/a.png', url: 'https://up' } as never
			},
			subir: async () => new Response(null, { status: 500 }),
		}).catch(e => e)
		expect(erro).toBeInstanceOf(ErroDaApi)
		expect((erro as ErroDaApi).codigo).toBe('PRINT_NAO_ENVIADO')
		expect(chamadas).toEqual(['/processos-caixa/p1/analise-de-credito/print/envio'])
	})
})

describe('análise de crédito · o nome do print baixado (task 96)', () => {
	it('a extensão vem do tipo que o storage devolveu', () => {
		expect(nomeDoPrint('image/jpeg')).toBe('print-da-analise.jpg')
		expect(nomeDoPrint('application/pdf')).toBe('print-da-analise.pdf')
		expect(nomeDoPrint('text/plain')).toBe('print-da-analise.bin')
	})
})
