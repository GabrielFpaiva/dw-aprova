import { describe, expect, it } from 'bun:test'
import { Banco } from '@financiamento/enums'
import {
	faltaNomearOBanco,
	MARCADOR_DO_BANCO,
	RESPOSTA_COMPARTILHAMENTO,
	respostaDeCompartilhamento,
} from './textos'

describe('titular · a resposta sugerida de "com quem compartilhamos"', () => {
	/**
	 * P2 do N4: a resposta sugerida (que aparece na A16 para o Gerente editar) dizia "Caixa Econômica
	 * Federal", e o processo pode ser de outro banco. Nada de "Caixa" no que a tela mostra.
	 */
	it('não afirma a Caixa', () => {
		expect(RESPOSTA_COMPARTILHAMENTO).not.toContain('Caixa')
	})

	/**
	 * Decisão 12 de 29/09: a LGPD (art. 18, VII) pede dizer com quem os dados foram compartilhados.
	 * "O banco que analisa o crédito" não nomeia ninguém; a sugestão traz o lugar do nome, à vista.
	 */
	it('traz o lugar do nome do banco para o Gerente preencher', () => {
		expect(RESPOSTA_COMPARTILHAMENTO).toContain(MARCADOR_DO_BANCO)
		expect(faltaNomearOBanco(RESPOSTA_COMPARTILHAMENTO)).toBe(true)
	})

	it('com o nome no lugar do marcador, o texto está pronto', () => {
		const pronta = RESPOSTA_COMPARTILHAMENTO.replace(MARCADOR_DO_BANCO, 'o Banco do Brasil')
		expect(faltaNomearOBanco(pronta)).toBe(false)
	})

	it('o marcador conta mesmo com outra caixa de letra', () => {
		expect(faltaNomearOBanco('Compartilhamos com [Nome do Banco].')).toBe(true)
	})
})

/**
 * Task 33: com o banco gravado no envio, a sugestão já sai com o nome de quem recebeu os documentos. Sem
 * processo enviado, fica o marcador, e a trava da decisão 12 segue valendo.
 */
describe('titular · a sugestão com os bancos dos processos enviados (task 33)', () => {
	it('sem banco, é a resposta de hoje, com o marcador', () => {
		expect(respostaDeCompartilhamento([])).toBe(RESPOSTA_COMPARTILHAMENTO)
		expect(faltaNomearOBanco(respostaDeCompartilhamento([]))).toBe(true)
	})
	it('com um banco, o nome por extenso com o artigo, e pronta para sair', () => {
		const texto = respostaDeCompartilhamento([Banco.CAIXA])
		expect(texto).toContain('são compartilhados com a Caixa Econômica Federal, para a análise')
		expect(faltaNomearOBanco(texto)).toBe(false)
		expect(respostaDeCompartilhamento([Banco.BANCO_DO_BRASIL])).toContain('com o Banco do Brasil, para')
	})
	it('com dois ou mais, "e" só antes do último, e sem repetir', () => {
		expect(respostaDeCompartilhamento([Banco.CAIXA, Banco.BANCO_DO_BRASIL, Banco.CAIXA])).toContain(
			'com a Caixa Econômica Federal e o Banco do Brasil, para',
		)
		expect(respostaDeCompartilhamento([Banco.CAIXA, Banco.ITAU, Banco.SANTANDER])).toContain(
			'com a Caixa Econômica Federal, o Itaú Unibanco e o Santander, para',
		)
	})
})
