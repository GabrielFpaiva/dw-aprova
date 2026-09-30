import { describe, expect, it } from 'bun:test'
import {
	dicaDoAnexar,
	enviarAnexo,
	erroDoArquivo,
	mensagemDoAnexo,
	NADA_A_ANEXAR,
	notaDoAnexo,
	SEM_NEGOCIACAO_PARA_ANEXAR,
	textoDoAviso,
	tiposParaAnexar,
} from './anexo'
import { ErroDaApi } from './api'

const linhas = [
	{ tipo: 'RG_CPF', nome: 'RG e CPF', acao: 'Abrir' },
	{ tipo: 'COMPROVANTE_RESIDENCIA', nome: 'Comprovante de residência', acao: 'Anexar' },
	{ tipo: 'CERTIDAO_NASCIMENTO', nome: 'Certidão de nascimento', acao: 'Pedir acesso ao Gerente' },
	{ tipo: 'EXTRATO_BANCARIO', nome: 'Extrato bancário', acao: 'Anexar' },
]

describe('hub · anexo da B09', () => {
	it('só os tipos cuja linha oferece "Anexar", na ordem da lista', () => {
		expect(tiposParaAnexar(linhas)).toEqual([
			{ valor: 'COMPROVANTE_RESIDENCIA', rotulo: 'Comprovante de residência' },
			{ valor: 'EXTRATO_BANCARIO', rotulo: 'Extrato bancário' },
		])
	})

	/** A leva pode pedir dois do mesmo tipo (dois contracheques, #98): a escolha não repete. */
	it('um tipo aparece uma vez, mesmo com duas vagas', () => {
		const duas = [
			{ tipo: 'CONTRACHEQUE', nome: 'Contracheque', acao: 'Anexar' },
			{ tipo: 'CONTRACHEQUE', nome: 'Contracheque', acao: 'Anexar' },
		]
		expect(tiposParaAnexar(duas)).toEqual([{ valor: 'CONTRACHEQUE', rotulo: 'Contracheque' }])
	})

	it('aprovado, em revisão e sem acesso não aceitam anexo', () => {
		expect(tiposParaAnexar(linhas.filter(l => l.acao !== 'Anexar'))).toEqual([])
	})

	it('sem negociação ativa, a navbar desliga com a dica de sempre', () => {
		expect(dicaDoAnexar(false, tiposParaAnexar(linhas))).toBe(SEM_NEGOCIACAO_PARA_ANEXAR)
	})

	it('sem tipo que aceite anexo, a navbar desliga em vez de abrir um modal vazio', () => {
		expect(dicaDoAnexar(true, [])).toBe(NADA_A_ANEXAR)
	})

	it('com negociação e tipo para anexar, liga', () => {
		expect(dicaDoAnexar(true, tiposParaAnexar(linhas))).toBeUndefined()
	})

	it('o aviso diz o que entrou e que o correspondente soube', () => {
		expect(textoDoAviso('RG e CPF', true)).toBe('RG e CPF anexado. O correspondente foi avisado.')
	})

	/**
	 * Achado do percurso de 29/09: antes da sinalização a negociação não tem correspondente, o
	 * anexo não avisa ninguém, e o aviso e a nota do modal diziam que avisava.
	 */
	it('sem correspondente na negociação, nem o aviso nem a nota dizem que ele soube', () => {
		expect(textoDoAviso('RG e CPF', false)).toBe('RG e CPF anexado.')
		expect(notaDoAnexo(false)).not.toMatch(/avisad/)
		expect(notaDoAnexo(true)).toBe('O correspondente é avisado assim que você anexar.')
	})
})

describe('hub · envio do anexo e os erros dele (anexo B, item 26)', () => {
	const passos = (subiu: boolean, confirmar: () => Promise<void> = async () => {}) => {
		const chamadas: string[] = []
		return {
			chamadas,
			passos: {
				iniciar: async () => {
					chamadas.push('iniciar')
					return { documentoId: 'doc-1', uploadUrl: 'https://storage/upload' }
				},
				subir: async (url: string) => {
					chamadas.push(`subir ${url}`)
					return subiu
				},
				confirmar: async (id: string) => {
					chamadas.push(`confirmar ${id}`)
					await confirmar()
				},
			},
		}
	}

	it('inicia, sobe e confirma', async () => {
		const { chamadas, passos: p } = passos(true)
		await enviarAnexo(p)
		expect(chamadas).toEqual(['iniciar', 'subir https://storage/upload', 'confirmar doc-1'])
	})

	/**
	 * O upload deu certo e o `/confirmar` falhou: na nova tentativa, a URL assinada não sobrescreve o
	 * objeto e o PUT falha. O arquivo já está lá: confirmar direto resolve.
	 */
	it('o PUT recusado numa retomada não impede confirmar o que já subiu', async () => {
		const { chamadas, passos: p } = passos(false)
		await enviarAnexo(p)
		expect(chamadas).toEqual(['iniciar', 'subir https://storage/upload', 'confirmar doc-1'])
	})

	it('PUT recusado e nada no storage: o erro diz que o arquivo não chegou', async () => {
		const { passos: p } = passos(false, async () => {
			throw new ErroDaApi(409, 'DOCUMENTO_NAO_ENVIADO')
		})
		let erro: unknown
		await enviarAnexo(p).catch(e => {
			erro = e
		})
		expect(mensagemDoAnexo(erro)).toBe('O arquivo não chegou ao servidor. Confira a conexão e tente de novo.')
	})

	it('cada recusa da API tem o seu texto', () => {
		expect(mensagemDoAnexo(new ErroDaApi(409, 'DOCUMENTO_JA_ANEXADO'))).toBe(
			'Esse documento já foi anexado. Atualize a página para ver a lista como está.',
		)
		expect(mensagemDoAnexo(new ErroDaApi(422, 'TIPO_NAO_EXIGIDO'))).toBe(
			'Esse tipo de documento não é pedido para este cliente.',
		)
		expect(mensagemDoAnexo(new ErroDaApi(422, 'ARQUIVO_DO_DOCUMENTO_INVALIDO'))).toBe(
			'O arquivo não foi aceito. Envie um PDF, JPG ou PNG.',
		)
		expect(mensagemDoAnexo(new ErroDaApi(404, 'DOCUMENTO_NAO_ENCONTRADO'))).toBe(
			'A negociação deste cliente não aceita mais anexos. Atualize a página.',
		)
		expect(mensagemDoAnexo(new ErroDaApi(401, 'NAO_AUTENTICADO'))).toBe(
			'Sua sessão expirou. Entre de novo para continuar.',
		)
	})

	it('o resto cai no genérico', () => {
		expect(mensagemDoAnexo(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(
			'Não foi possível anexar agora. Tente de novo.',
		)
		expect(mensagemDoAnexo(new Error('rede'))).toBe('Não foi possível anexar agora. Tente de novo.')
	})

	/**
	 * Review da varredura do corretor: o arraste passa por cima do `accept` do campo, e um .docx solto
	 * na área ia à API, que recusava com ENTRADA_INVALIDA e a tela dizia "Tente de novo".
	 */
	it('arquivo fora de PDF, JPG ou PNG é recusado na tela, antes de ir à API', () => {
		const docx = { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 10 }
		expect(erroDoArquivo(docx, 10)).toBe('O arquivo não foi aceito. Envie um PDF, JPG ou PNG.')
		expect(erroDoArquivo({ type: '', size: 10 }, 10)).toBe(
			'O arquivo não foi aceito. Envie um PDF, JPG ou PNG.',
		)
		for (const type of ['application/pdf', 'image/jpeg', 'image/png'])
			expect(erroDoArquivo({ type, size: 10 }, 10)).toBeUndefined()
	})

	it('arquivo acima do limite da G05 é recusado na tela', () => {
		expect(erroDoArquivo({ type: 'application/pdf', size: 10 * 1024 * 1024 + 1 }, 10)).toBe(
			'O arquivo passa do limite de 10 MB.',
		)
	})
})
