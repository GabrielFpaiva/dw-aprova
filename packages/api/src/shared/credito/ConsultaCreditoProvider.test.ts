import { describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import { TempoEsgotado } from '@shared/utils/comLimite'
import { ConsultaCreditoNaoConfigurada } from './ConsultaCreditoNaoConfigurada'
import { ehFalhaDoBureau } from './ConsultaCreditoProvider'
import { MockConsultaCreditoProvider } from './MockConsultaCreditoProvider'
import { SerasaConsultaCreditoProvider } from './SerasaConsultaCreditoProvider'

const CPF = '52998224725'
const codigo = (erro: unknown) => (erro as BaseError).code

describe('MockConsultaCreditoProvider', () => {
	it('libera por padrão e registra quem consultou', async () => {
		const provider = new MockConsultaCreditoProvider()
		expect(await provider.consultar(CPF)).toBe('LIBERADO')
		expect(provider.consultados).toEqual([CPF])
	})

	it('bloqueia, falha ou não responde conforme o cenário', async () => {
		const provider = new MockConsultaCreditoProvider()
		provider.cenario = 'BLOQUEIA'
		expect(await provider.consultar(CPF)).toBe('BLOQUEADO')

		provider.cenario = 'FALHA'
		expect(codigo(await provider.consultar(CPF).catch(e => e))).toBe('BUREAU_INDISPONIVEL')

		provider.cenario = 'SEM_RESPOSTA'
		const corrida = await Promise.race([provider.consultar(CPF), Bun.sleep(20).then(() => 'esperou')])
		expect(corrida).toBe('esperou')
	})

	it('lê o cenário do ambiente e recusa um valor desconhecido', () => {
		const antes = process.env.CONSULTA_CREDITO_CENARIO
		try {
			process.env.CONSULTA_CREDITO_CENARIO = 'BLOQUEIA'
			expect(new MockConsultaCreditoProvider().cenario).toBe('BLOQUEIA')
			process.env.CONSULTA_CREDITO_CENARIO = 'TALVEZ'
			expect(() => new MockConsultaCreditoProvider()).toThrow('CONSULTA_CREDITO_CENARIO')
		} finally {
			if (antes === undefined) delete process.env.CONSULTA_CREDITO_CENARIO
			else process.env.CONSULTA_CREDITO_CENARIO = antes
		}
	})
})

describe('ConsultaCreditoNaoConfigurada', () => {
	it('falha toda consulta, e a falha é de bureau (retentável), não de programação', async () => {
		const erro = await new ConsultaCreditoNaoConfigurada().consultar(CPF).catch(e => e)
		expect(codigo(erro)).toBe('BUREAU_NAO_CONFIGURADO')
		expect(ehFalhaDoBureau(erro)).toBe(true)
	})
})

describe('configurado', () => {
	it('só a produção sem credencial se declara não configurada', () => {
		expect(new MockConsultaCreditoProvider().configurado).toBe(true)
		expect(new ConsultaCreditoNaoConfigurada().configurado).toBe(false)
	})
})

describe('SerasaConsultaCreditoProvider', () => {
	it('exige a credencial em vez de consultar sem ela', () => {
		const antes = { ...process.env }
		delete process.env.SERASA_API_URL
		delete process.env.SERASA_CLIENT_ID
		delete process.env.SERASA_CLIENT_SECRET
		try {
			expect(() => new SerasaConsultaCreditoProvider()).toThrow('SERASA_API_URL')
		} finally {
			Object.assign(process.env, antes)
		}
	})

	/**
	 * A credencial no ambiente não basta: sem o `fetch`, declarar-se configurado faria todo cadastro
	 * cair em `FALHOU`. O dia em que o `consultar` existir, este teste muda junto.
	 */
	it('com a credencial mas sem o contrato, não se declara configurado', () => {
		const chaves = ['SERASA_API_URL', 'SERASA_CLIENT_ID', 'SERASA_CLIENT_SECRET'] as const
		const antes = Object.fromEntries(chaves.map(chave => [chave, process.env[chave]]))
		process.env.SERASA_API_URL = 'https://serasa.invalido'
		process.env.SERASA_CLIENT_ID = 'id-de-teste'
		process.env.SERASA_CLIENT_SECRET = 'segredo-de-teste'
		try {
			expect(new SerasaConsultaCreditoProvider().configurado).toBe(false)
		} finally {
			for (const chave of chaves) {
				if (antes[chave] === undefined) delete process.env[chave]
				else process.env[chave] = antes[chave]
			}
		}
	})
})

describe('ehFalhaDoBureau', () => {
	it('aceita os códigos do bureau e o tempo esgotado, e recusa o resto', () => {
		expect(ehFalhaDoBureau(new TempoEsgotado(10))).toBe(true)
		expect(ehFalhaDoBureau(new TypeError('x is undefined'))).toBe(false)
		expect(ehFalhaDoBureau(new Error('qualquer'))).toBe(false)
	})

	it('BaseError só conta pelo código: um código fora da lista é defeito e sobe', () => {
		expect(ehFalhaDoBureau(new BaseError('BUREAU_INDISPONIVEL'))).toBe(true)
		expect(ehFalhaDoBureau(new BaseError('OUTRO'))).toBe(false)
	})
})
