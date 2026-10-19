import { describe, expect, it } from 'bun:test'
import { ErroDaApi, ErroDeRede } from '../api/erros'
import { destinoDaIdentificacao, reacaoAoErroDaEntrada } from './reacoes'

describe('para onde a identificação leva', () => {
	it('cada situação tem a sua tela', () => {
		expect(destinoDaIdentificacao({ situacao: 'CODIGO_ENVIADO', desafioId: 'd', destino: 'x' })).toBe(
			'/codigo',
		)
		expect(destinoDaIdentificacao({ situacao: 'INFORME_CONTATO', desafioId: 'd' })).toBe('/email')
		expect(destinoDaIdentificacao({ situacao: 'FALE_COM_A_DW' })).toBe('/fale-com-a-dw')
	})
})

describe('o que a entrada faz com cada erro', () => {
	it('termos que mudaram voltam à 03, do CPF e do código', () => {
		expect(reacaoAoErroDaEntrada(new ErroDaApi(422, 'TERMOS_DESATUALIZADOS'))).toEqual({ tipo: 'termos' })
	})

	it('o desafio vencido ou inválido volta ao CPF com o aviso', () => {
		for (const codigo of ['DESAFIO_EXPIRADO', 'DESAFIO_INVALIDO'])
			expect(reacaoAoErroDaEntrada(new ErroDaApi(410, codigo))).toEqual({ tipo: 'venceu' })
	})

	it('o resto fica na tela, com a mensagem do mapa', () => {
		expect(
			reacaoAoErroDaEntrada(new ErroDaApi(422, 'CODIGO_INVALIDO', { tentativasRestantes: '4' })),
		).toEqual({
			tipo: 'mensagem',
			mensagem: 'Código errado. Restam 4 tentativas.',
		})
		expect(reacaoAoErroDaEntrada(new ErroDeRede())).toEqual({
			tipo: 'mensagem',
			mensagem: 'Sem conexão. Confira a internet e tente de novo.',
		})
	})
})
