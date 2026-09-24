import { describe, expect, it } from 'bun:test'
import { ResultadoConsulta } from '@credito/enums'
import type { BaseError } from '@shared/types/BaseError'
import { ConsultaSerasa } from './ConsultaSerasa'

const CPF = '52998224725'
const EM = new Date('2026-09-23T12:00:00Z')
const DIA = 24 * 60 * 60 * 1000

const registrar = (
	resultado: ResultadoConsulta,
	extra: Partial<Parameters<typeof ConsultaSerasa.registrar>[0]> = {},
) =>
	ConsultaSerasa.registrar({
		cpf: CPF,
		resultado,
		em: EM,
		janelaDias: 30,
		autorId: null,
		consentimento: null,
		erro: null,
		...extra,
	})

describe('ConsultaSerasa', () => {
	it('resposta do bureau vale pela janela', () => {
		const consulta = registrar(ResultadoConsulta.LIBERADO)
		expect(consulta.validaAte).toEqual(new Date(EM.getTime() + 30 * DIA))
		expect(consulta.valeEm(new Date(EM.getTime() + 29 * DIA))).toBe(true)
		expect(consulta.valeEm(new Date(EM.getTime() + 30 * DIA))).toBe(false)
		expect(consulta.tentativas).toBe(1)
	})

	it('FALHOU nunca vale: senão uma falha travaria o CPF pela janela inteira', () => {
		const consulta = registrar(ResultadoConsulta.FALHOU, { erro: 'BUREAU_INDISPONIVEL' })
		expect(consulta.valeEm(EM)).toBe(false)
		expect(consulta.erro).toBe('BUREAU_INDISPONIVEL')
	})

	it('nova tentativa sobre FALHOU conta e, respondida, passa a valer', () => {
		const consulta = registrar(ResultadoConsulta.FALHOU, { erro: 'BUREAU_INDISPONIVEL' })
		const depois = new Date(EM.getTime() + 3_600_000)

		consulta.registrarTentativa({
			resultado: ResultadoConsulta.FALHOU,
			em: depois,
			janelaDias: 30,
			erro: 'SEM_RESPOSTA',
		})
		expect(consulta.tentativas).toBe(2)
		expect(consulta.consultadaEm).toEqual(depois)
		expect(consulta.erro).toBe('SEM_RESPOSTA')

		consulta.registrarTentativa({
			resultado: ResultadoConsulta.BLOQUEADO,
			em: depois,
			janelaDias: 30,
			erro: null,
		})
		expect(consulta.tentativas).toBe(3)
		expect(consulta.resultado).toBe(ResultadoConsulta.BLOQUEADO)
		expect(consulta.erro).toBeNull()
		expect(consulta.valeEm(depois)).toBe(true)
	})

	it('consulta respondida não aceita nova tentativa', () => {
		const consulta = registrar(ResultadoConsulta.LIBERADO)
		let erro: unknown
		try {
			consulta.registrarTentativa({
				resultado: ResultadoConsulta.BLOQUEADO,
				em: EM,
				janelaDias: 30,
				erro: null,
			})
		} catch (e) {
			erro = e
		}
		expect((erro as BaseError).code).toBe('CONSULTA_JA_RESPONDIDA')
	})

	it('guarda o autor e o consentimento do Hub', () => {
		const autorId = crypto.randomUUID()
		const consulta = registrar(ResultadoConsulta.LIBERADO, { autorId, consentimento: true })
		expect(consulta.autorId).toBe(autorId)
		expect(consulta.consentimento).toBe(true)
	})

	it('CPF inválido não vira consulta', () => {
		expect(() => registrar(ResultadoConsulta.LIBERADO, { cpf: '11111111111' })).toThrow()
	})
})
