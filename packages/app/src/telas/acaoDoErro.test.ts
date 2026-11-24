import { describe, expect, it } from 'bun:test'
import { ErroDoCofre } from '../api/cofre'
import { ErroDaApi, ErroDeRede } from '../api/erros'
import { acaoDoErro } from './acaoDoErro'

describe('acaoDoErro (o botão da tela de erro)', () => {
	it('erro que se repete não oferece "Tentar de novo"', () => {
		expect(acaoDoErro(new ErroDaApi(404, 'JORNADA_NAO_ENCONTRADA'))).toEqual({
			tipo: 'entrar',
			rotulo: 'Entrar de novo',
		})
		for (const codigo of [
			'EMPREENDIMENTO_NAO_ENCONTRADO',
			'EMPREENDIMENTO_INDISPONIVEL',
			'UNIDADE_INDISPONIVEL',
		])
			expect(acaoDoErro(new ErroDaApi(404, codigo))).toEqual({
				tipo: 'explorar',
				rotulo: 'Ver outros imóveis',
			})
	})

	it('a sessão que terminou leva a entrar de novo', () => {
		expect(acaoDoErro(new ErroDaApi(401, 'SESSAO_INVALIDA'))).toEqual({
			tipo: 'entrar',
			rotulo: 'Entrar de novo',
		})
	})

	it('o cofre que não lê leva a entrar de novo: repetir daria o mesmo erro', () => {
		expect(acaoDoErro(new ErroDoCofre())).toEqual({ tipo: 'entrar', rotulo: 'Entrar de novo' })
	})

	it('rede, 5xx e código desconhecido tentam de novo', () => {
		for (const erro of [
			new ErroDeRede(),
			new ErroDaApi(502, 'ERRO_INESPERADO'),
			new ErroDaApi(500, 'NOVO'),
			new Error(),
		])
			expect(acaoDoErro(erro)).toEqual({ tipo: 'tentar', rotulo: 'Tentar de novo' })
	})

	/** Review da #302: o texto do código manda entrar de novo, e "Tentar de novo" releria o mesmo 404. */
	it('o cadastro que não existe mais leva a entrar de novo', () => {
		expect(acaoDoErro(new ErroDaApi(404, 'CLIENTE_NAO_ENCONTRADO')).tipo).toBe('entrar')
	})
})
