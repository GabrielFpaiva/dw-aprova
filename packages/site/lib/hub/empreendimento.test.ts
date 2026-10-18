import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { mensagemAoSalvarEmpreendimento } from './empreendimento'
import { textoGeralDaAcao } from './falhas'

describe('hub · o erro ao salvar o empreendimento (novo e editar)', () => {
	/** Task 101, A22: o mapa próprio mandava "tente de novo" num 500 depois do commit, e repetir criava em dobro. */
	it('o 500 depois do commit não manda tentar de novo', () => {
		const erro = new ErroDaApi(500, 'SAIDA_INVALIDA')
		const texto = mensagemAoSalvarEmpreendimento(erro)
		expect(texto).toBe(textoGeralDaAcao(erro) as string)
		expect(texto).not.toMatch(/nada foi salvo/i)
		expect(texto).toContain('pode já ter sido concluído')
	})

	it('o 403 de papel vem pelo texto geral', () => {
		const erro = new ErroDaApi(403, 'NAO_AUTORIZADO')
		expect(mensagemAoSalvarEmpreendimento(erro)).toBe(textoGeralDaAcao(erro) as string)
	})

	it('os códigos do mapa continuam com o texto deles', () => {
		expect(mensagemAoSalvarEmpreendimento(new ErroDaApi(400, 'ENTRADA_INVALIDA'))).toBe(
			'A API recusou algum campo. Confira os dados e tente de novo.',
		)
		expect(mensagemAoSalvarEmpreendimento(new ErroDaApi(404, 'EMPREENDIMENTO_NAO_ENCONTRADO'))).toBe(
			'Esse empreendimento não existe mais. Volte para Imóveis.',
		)
	})

	it('no cadastro, o 500 depois do commit manda conferir em Imóveis, onde o empreendimento aparece', () => {
		const erro = new ErroDaApi(500, 'SAIDA_INVALIDA')
		expect(mensagemAoSalvarEmpreendimento(erro, { novo: true })).toBe(
			'O pedido chegou ao servidor e pode já ter sido concluído. Confira em Imóveis antes de criar de novo.',
		)
		expect(mensagemAoSalvarEmpreendimento(erro)).toBe(textoGeralDaAcao(erro) as string)
	})

	it('no cadastro, os outros erros seguem o mapa', () => {
		expect(mensagemAoSalvarEmpreendimento(new ErroDaApi(403, 'NAO_AUTORIZADO'), { novo: true })).toBe(
			'Você não tem permissão para fazer isso.',
		)
	})

	it('a falha antes do commit ainda deixa tentar de novo', () => {
		expect(mensagemAoSalvarEmpreendimento(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(
			'Não deu para salvar agora. Nada foi salvo — tente de novo.',
		)
	})
})
