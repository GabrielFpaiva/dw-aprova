import { describe, expect, it } from 'bun:test'
import {
	dicaDoAnexar,
	NADA_A_ANEXAR,
	SEM_NEGOCIACAO_PARA_ANEXAR,
	textoDoAviso,
	tiposParaAnexar,
} from './anexo'

const linhas = [
	{ tipo: 'RG_CPF', nome: 'RG e CPF', acao: 'Abrir' },
	{ tipo: 'COMPROVANTE_RESIDENCIA', nome: 'Comprovante de residência', acao: 'Anexar' },
	{ tipo: 'CERTIDAO_NASCIMENTO', nome: 'Certidão de nascimento', acao: 'Pedir acesso ao Dono' },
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
		expect(textoDoAviso('RG e CPF')).toBe('RG e CPF anexado. O correspondente foi avisado.')
	})
})
