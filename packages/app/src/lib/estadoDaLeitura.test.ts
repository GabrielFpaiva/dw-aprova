import { describe, expect, it } from 'bun:test'
import { type EstadoDaLeitura, estadoDaLeitura } from './estadoDaLeitura'

/**
 * Review 4 da D: o estado de uma tela que escreve a partir de um dado em cache. A tabela inteira das cinco entradas: o
 * aviso só com a falha assentada (ou com o "Tentar de novo" relendo, ou com a releitura pausada sem rede), a trava também
 * com a releitura no ar.
 */
describe('estadoDaLeitura', () => {
	const casos: [
		temDado: boolean,
		erro: boolean,
		relendo: boolean,
		tentandoDeNovo: boolean,
		pausado: boolean,
		esperado: EstadoDaLeitura,
	][] = [
		// sem dado, quem decide é a rota (o carregando ou o boundary): nada a travar aqui
		[false, false, false, false, false, 'livre'],
		[false, false, true, false, false, 'livre'],
		[false, true, false, false, false, 'livre'],
		[false, true, true, true, false, 'livre'],
		[false, false, false, false, true, 'livre'],
		// com dado e sem erro: livre, ou ocupado enquanto relê
		[true, false, false, false, false, 'livre'],
		[true, false, true, false, false, 'ocupado'],
		// o "Tentar de novo" pediu a releitura: o aviso fica, com ou sem erro (a pausa não é erro; a rede de volta relê sem ele)
		[true, false, true, true, false, 'semSituacao'],
		[true, false, false, true, false, 'semSituacao'],
		// a falha assentada: o aviso
		[true, true, false, false, false, 'semSituacao'],
		[true, true, false, true, false, 'semSituacao'],
		// o erro de antes com uma releitura que ninguém pediu (a de montagem): trava, sem aviso
		[true, true, true, false, false, 'ocupado'],
		// o "Tentar de novo" relendo: o aviso fica, com o botão que gira
		[true, true, true, true, false, 'semSituacao'],
		// a releitura pausada sem rede (`fetchStatus: 'paused'`: não está no ar nem falhou): o dado pode estar velho, o aviso
		// e a trava valem, também com o "Tentar de novo" pendente (ele só assenta quando a rede volta)
		[true, false, false, false, true, 'semSituacao'],
		[true, false, false, true, true, 'semSituacao'],
		[true, true, false, false, true, 'semSituacao'],
	]
	for (const [temDado, erro, relendo, tentandoDeNovo, pausado, esperado] of casos) {
		it(`dado ${temDado}, erro ${erro}, relendo ${relendo}, tentando de novo ${tentandoDeNovo}, pausado ${pausado}: ${esperado}`, () => {
			expect(estadoDaLeitura({ temDado, erro, relendo, tentandoDeNovo, pausado })).toBe(esperado)
		})
	}
})
