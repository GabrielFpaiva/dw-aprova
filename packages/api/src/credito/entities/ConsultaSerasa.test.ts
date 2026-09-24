import { describe, expect, it } from 'bun:test'
import { ResultadoConsulta } from '@credito/enums'
import { TETO_DE_TENTATIVAS } from '@credito/regras'
import { BaseError } from '@shared/types/BaseError'
import { ConsultaSerasa, type ConsultaSerasaProps } from './ConsultaSerasa'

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
	it('esgotou: FALHOU no teto de tentativas, e só assim', () => {
		const consulta = registrar(ResultadoConsulta.FALHOU, { erro: 'BUREAU_INDISPONIVEL' })
		for (let i = 1; i < TETO_DE_TENTATIVAS; i++) {
			expect(consulta.esgotou()).toBe(false)
			consulta.registrarTentativa({
				resultado: ResultadoConsulta.FALHOU,
				em: EM,
				janelaDias: 30,
				erro: 'SEM_RESPOSTA',
			})
		}
		expect(consulta.tentativas).toBe(TETO_DE_TENTATIVAS)
		expect(consulta.esgotou()).toBe(true)
		expect(registrar(ResultadoConsulta.LIBERADO).esgotou()).toBe(false)
	})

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

	it('a tentativa que traz autor e consentimento os grava; a que vem sem eles não apaga', () => {
		const CORRETOR = '00000000-0000-4000-8000-0000000000c1'
		const consulta = registrar(ResultadoConsulta.FALHOU, { erro: 'BUREAU_INDISPONIVEL' })
		expect(consulta.autorId).toBeNull()
		expect(consulta.consentimento).toBeNull()

		consulta.registrarTentativa({
			resultado: ResultadoConsulta.FALHOU,
			em: EM,
			janelaDias: 30,
			erro: 'SEM_RESPOSTA',
			autorId: CORRETOR,
			consentimento: true,
		})
		expect(consulta.autorId).toBe(CORRETOR)
		expect(consulta.consentimento).toBe(true)

		consulta.registrarTentativa({
			resultado: ResultadoConsulta.FALHOU,
			em: EM,
			janelaDias: 30,
			erro: 'SEM_RESPOSTA',
			autorId: null,
			consentimento: null,
		})
		expect(consulta.autorId).toBe(CORRETOR)
		expect(consulta.consentimento).toBe(true)
		expect(consulta.tentativas).toBe(3)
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
		let erro: unknown
		try {
			registrar(ResultadoConsulta.LIBERADO, { cpf: '11111111111' })
		} catch (e) {
			erro = e
		}
		expect((erro as BaseError).code).toBe('CPF_INVALIDO')
	})

	// O CHECK do banco espelha isto: erro sem falha seria uma resposta com motivo de falha.
	it('só FALHOU guarda erro, na consulta nova e na tentativa', () => {
		expect(registrar(ResultadoConsulta.LIBERADO, { erro: 'BUREAU_INDISPONIVEL' }).erro).toBeNull()

		const consulta = registrar(ResultadoConsulta.FALHOU, { erro: 'BUREAU_INDISPONIVEL' })
		consulta.registrarTentativa({
			resultado: ResultadoConsulta.BLOQUEADO,
			em: EM,
			janelaDias: 30,
			erro: 'SEM_RESPOSTA',
		})
		expect(consulta.erro).toBeNull()
	})

	// Uma linha corrompida entrava calada e só aparecia como reuso indevido ou consulta paga de novo.
	describe('restore recusa linha corrompida', () => {
		const props = (over: Partial<ConsultaSerasaProps> = {}): ConsultaSerasaProps => ({
			id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
			cpf: CPF,
			resultado: ResultadoConsulta.LIBERADO,
			consultadaEm: EM,
			validaAte: new Date(EM.getTime() + 30 * DIA),
			autorId: null,
			consentimento: null,
			tentativas: 1,
			erro: null,
			...over,
		})

		const esperaCorrompida = (over: Partial<ConsultaSerasaProps>) => {
			try {
				ConsultaSerasa.restore(props(over))
			} catch (erro) {
				expect(erro).toBeInstanceOf(BaseError)
				expect((erro as BaseError).code).toBe('CONSULTA_CORROMPIDA')
				return
			}
			throw new Error('restore aceitou props corrompida')
		}

		it('aceita as linhas que registrar grava', () => {
			expect(ConsultaSerasa.restore(props()).resultado).toBe(ResultadoConsulta.LIBERADO)
			const falhou = ConsultaSerasa.restore(
				props({
					resultado: ResultadoConsulta.FALHOU,
					validaAte: EM,
					erro: 'BUREAU_INDISPONIVEL',
					consentimento: true,
				}),
			)
			expect(falhou.tentativas).toBe(1)
		})

		it('resultado desconhecido', () => {
			esperaCorrompida({ resultado: 'TALVEZ' as ResultadoConsulta })
		})

		it('tentativas fora de inteiro >= 1', () => {
			esperaCorrompida({ tentativas: 0 })
			esperaCorrompida({ tentativas: 1.5 })
		})

		it('FALHOU com janela', () => {
			esperaCorrompida({ resultado: ResultadoConsulta.FALHOU, validaAte: new Date(EM.getTime() + DIA) })
		})

		it('resposta com a janela vazia', () => {
			esperaCorrompida({ validaAte: EM })
			esperaCorrompida({ resultado: ResultadoConsulta.BLOQUEADO, validaAte: new Date(EM.getTime() - DIA) })
		})

		it('erro numa resposta do bureau', () => {
			esperaCorrompida({ erro: 'BUREAU_INDISPONIVEL' })
		})

		it('consentimento false', () => {
			esperaCorrompida({ consentimento: false as unknown as true })
		})
	})
})
