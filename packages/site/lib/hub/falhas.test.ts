import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { mensagemAoSalvar, mensagemDaAcao, motivoDaFalha, textoDaFalhaDeLeitura } from './falhas'

const GENERICA = () => 'Não foi possível concluir. Tente de novo.'

describe('hub · o motivo de uma leitura que falhou', () => {
	it('401 é a sessão que caiu', () => {
		expect(motivoDaFalha(new ErroDaApi(401, 'NAO_AUTENTICADO'))).toBe('sessao')
	})

	it('403 é falta de permissão, não falha passageira', () => {
		expect(motivoDaFalha(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe('sem-permissao')
	})

	it('404 é o que não existe mais', () => {
		expect(motivoDaFalha(new ErroDaApi(404, 'NEGOCIACAO_NAO_ENCONTRADA'))).toBe('nao-encontrado')
	})

	it('5xx, rede e erro que não é da API são falha: tentar de novo pode resolver', () => {
		expect(motivoDaFalha(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe('falha')
		expect(motivoDaFalha(new ErroDaApi(502, null))).toBe('falha')
		expect(motivoDaFalha(new TypeError('Failed to fetch'))).toBe('falha')
		expect(motivoDaFalha(undefined)).toBe('falha')
	})
})

describe('hub · o que a tela diz da leitura que falhou', () => {
	it('só a falha passageira oferece "Tentar de novo"', () => {
		expect(textoDaFalhaDeLeitura('falha').tentarDeNovo).toBe(true)
		expect(textoDaFalhaDeLeitura('sem-permissao').tentarDeNovo).toBe(false)
		expect(textoDaFalhaDeLeitura('nao-encontrado').tentarDeNovo).toBe(false)
		expect(textoDaFalhaDeLeitura('sessao').tentarDeNovo).toBe(false)
	})

	it('sem permissão diz isso, e não "tente de novo"', () => {
		const { texto } = textoDaFalhaDeLeitura('sem-permissao')
		expect(texto).toContain('permissão')
		expect(texto.toLowerCase()).not.toContain('tent')
	})

	it('a falha passageira mantém o texto de sempre', () => {
		expect(textoDaFalhaDeLeitura('falha').texto).toBe('Não foi possível carregar esta tela.')
	})
})

describe('hub · o texto de uma ação que falhou', () => {
	it('403 diz que falta permissão, qualquer que seja o mapa da tela', () => {
		const texto = mensagemDaAcao(new ErroDaApi(403, 'NAO_AUTORIZADO'), GENERICA)
		expect(texto).toBe('Você não tem permissão para fazer isso.')
	})

	it('401 diz que a sessão expirou', () => {
		expect(mensagemDaAcao(new ErroDaApi(401, 'NAO_AUTENTICADO'), GENERICA)).toBe(
			'A sua sessão expirou. Entre de novo.',
		)
	})

	it('o resto segue o mapa da tela', () => {
		const mapa = (e: unknown) => (e instanceof ErroDaApi && e.codigo === 'X' ? 'texto de X' : 'genérica')
		expect(mensagemDaAcao(new ErroDaApi(409, 'X'), mapa)).toBe('texto de X')
		expect(mensagemDaAcao(new ErroDaApi(500, null), mapa)).toBe('genérica')
	})
})

describe('hub · o texto de um salvar que falhou (Alertas, Disponibilidade)', () => {
	/** As duas telas usavam o mapa da negociação, e a entrada inválida pedia "Escreva o motivo". */
	it('entrada inválida não fala de motivo nenhum', () => {
		expect(mensagemAoSalvar(new ErroDaApi(400, 'ENTRADA_INVALIDA'))).toBe(
			'Não foi possível salvar. Tente de novo.',
		)
	})

	it('403 diz que falta permissão', () => {
		expect(mensagemAoSalvar(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe(
			'Você não tem permissão para fazer isso.',
		)
	})
})
