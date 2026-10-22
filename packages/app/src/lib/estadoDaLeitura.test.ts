import { describe, expect, it } from 'bun:test'
import { type EstadoDaLeitura, estadoDaLeitura } from './estadoDaLeitura'

/**
 * Review 4 da D: o estado de uma tela que escreve a partir de um dado em cache. A tabela inteira das quatro entradas: o
 * aviso só com a falha assentada (ou com o "Tentar de novo" relendo), a trava também com a releitura no ar.
 */
describe('estadoDaLeitura', () => {
	const casos: [
		temDado: boolean,
		erro: boolean,
		relendo: boolean,
		tentandoDeNovo: boolean,
		esperado: EstadoDaLeitura,
	][] = [
		// sem dado, quem decide é a rota (o carregando ou o boundary): nada a travar aqui
		[false, false, false, false, 'livre'],
		[false, false, true, false, 'livre'],
		[false, true, false, false, 'livre'],
		[false, true, true, true, 'livre'],
		// com dado e sem erro: livre, ou ocupado enquanto relê
		[true, false, false, false, 'livre'],
		[true, false, true, false, 'ocupado'],
		[true, false, true, true, 'ocupado'],
		// a falha assentada: o aviso
		[true, true, false, false, 'semSituacao'],
		[true, true, false, true, 'semSituacao'],
		// o erro de antes com uma releitura que ninguém pediu (a de montagem): trava, sem aviso
		[true, true, true, false, 'ocupado'],
		// o "Tentar de novo" relendo: o aviso fica, com o botão que gira
		[true, true, true, true, 'semSituacao'],
	]
	for (const [temDado, erro, relendo, tentandoDeNovo, esperado] of casos) {
		it(`dado ${temDado}, erro ${erro}, relendo ${relendo}, tentando de novo ${tentandoDeNovo}: ${esperado}`, () => {
			expect(estadoDaLeitura({ temDado, erro, relendo, tentandoDeNovo })).toBe(esperado)
		})
	}
})
