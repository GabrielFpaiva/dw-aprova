import { beforeEach, describe, expect, it } from 'bun:test'
import { fluxo } from './fluxo'

describe('fluxo da entrada', () => {
	beforeEach(() => fluxo.zerar())

	it('começa vazio: sem aceite, sem desafio', () => {
		expect(fluxo.ler()).toEqual({
			aceite: false,
			codigoCorretor: null,
			cpf: null,
			desafioId: null,
			destino: null,
		})
	})

	it('CODIGO_ENVIADO guarda o desafio e o destino mascarado', () => {
		fluxo.aceitar()
		fluxo.identificado('52998224725', {
			situacao: 'CODIGO_ENVIADO',
			desafioId: 'd1',
			destino: 'm***@gmail.com',
		})
		expect(fluxo.ler()).toMatchObject({ cpf: '52998224725', desafioId: 'd1', destino: 'm***@gmail.com' })
	})

	it('INFORME_CONTATO guarda o desafio sem destino; o contato informado completa', () => {
		fluxo.identificado('11144477735', { situacao: 'INFORME_CONTATO', desafioId: 'd2' })
		expect(fluxo.ler().destino).toBeNull()
		fluxo.contatoInformado('m***@gmail.com')
		expect(fluxo.ler().destino).toBe('m***@gmail.com')
	})

	it('FALE_COM_A_DW não guarda CPF nem desafio', () => {
		fluxo.identificado('52998224725', { situacao: 'FALE_COM_A_DW' })
		expect(fluxo.ler()).toMatchObject({ cpf: null, desafioId: null })
	})

	it('o código do corretor do link sobrevive ao recomeço pelo CPF, e só a entrada concluída o apaga', () => {
		fluxo.guardarCorretor('ANA1')
		fluxo.aceitar()
		fluxo.identificado('52998224725', { situacao: 'CODIGO_ENVIADO', desafioId: 'd1', destino: 'x' })
		fluxo.recomecarPeloCpf()
		expect(fluxo.ler()).toMatchObject({ codigoCorretor: 'ANA1', cpf: null, desafioId: null, aceite: true })
		fluxo.zerar()
		expect(fluxo.ler().codigoCorretor).toBeNull()
	})

	it('o link sem código não apaga o que veio antes', () => {
		fluxo.guardarCorretor('ANA1')
		fluxo.guardarCorretor(undefined)
		expect(fluxo.ler().codigoCorretor).toBe('ANA1')
	})

	it('zerar apaga o CPF (recarregar a página tem o mesmo efeito: só memória)', () => {
		fluxo.identificado('52998224725', { situacao: 'CODIGO_ENVIADO', desafioId: 'd1', destino: 'x' })
		fluxo.zerar()
		expect(fluxo.ler().cpf).toBeNull()
	})

	it('termos que mudaram pedem o aceite de novo', () => {
		fluxo.aceitar()
		fluxo.exigirNovoAceite()
		expect(fluxo.ler().aceite).toBe(false)
	})

	it('quem assina é avisado de cada mudança', () => {
		let avisos = 0
		const parar = fluxo.assinar(() => avisos++)
		fluxo.aceitar()
		parar()
		fluxo.aceitar()
		expect(avisos).toBe(1)
	})
})
