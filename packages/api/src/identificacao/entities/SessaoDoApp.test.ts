import { describe, expect, it } from 'bun:test'
import { tryCatch } from '@shared/utils/TryCatch'
import { hashDe } from '../objects'
import { SessaoDoApp } from './SessaoDoApp'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const T0 = new Date('2026-10-15T12:00:00Z')
const dia = 24 * 60 * 60_000
const codigoDoErro = (fn: () => unknown) => (tryCatch(fn).error as { code?: string } | null)?.code

describe('SessaoDoApp', () => {
	it('abre com um refresh aleatório, guardado só em hash, de 30 dias', () => {
		const { sessao, refreshToken } = SessaoDoApp.abrir(CLIENTE, T0)
		expect(refreshToken.length).toBeGreaterThanOrEqual(43)
		expect(sessao.refreshHash).toBe(hashDe(refreshToken))
		expect(JSON.stringify(sessao.props())).not.toContain(refreshToken)
		expect(sessao.expiraEm.getTime()).toBe(T0.getTime() + 30 * dia)
	})

	it('renovar cria a seguinte e marca esta como substituída', () => {
		const { sessao } = SessaoDoApp.abrir(CLIENTE, T0)
		const { seguinte, refreshToken } = sessao.renovar(new Date(T0.getTime() + dia))
		expect(sessao.foiSubstituida).toBe(true)
		expect(seguinte.refreshHash).toBe(hashDe(refreshToken))
		expect(seguinte.props().id).not.toBe(sessao.props().id)
	})

	it('renovar uma substituída, revogada ou vencida é sessão inválida', () => {
		const a = SessaoDoApp.abrir(CLIENTE, T0).sessao
		a.renovar(T0)
		expect(codigoDoErro(() => a.renovar(T0))).toBe('SESSAO_INVALIDA')

		const b = SessaoDoApp.abrir(CLIENTE, T0).sessao
		b.revogar(T0)
		expect(codigoDoErro(() => b.renovar(T0))).toBe('SESSAO_INVALIDA')

		const c = SessaoDoApp.abrir(CLIENTE, T0).sessao
		expect(codigoDoErro(() => c.renovar(new Date(T0.getTime() + 30 * dia + 1)))).toBe('SESSAO_INVALIDA')
	})

	it('renova no instante exato dos 30 dias e recusa 1 ms depois', () => {
		const a = SessaoDoApp.abrir(CLIENTE, T0).sessao
		expect(a.vigente(new Date(T0.getTime() + 30 * dia))).toBe(true)
		a.renovar(new Date(T0.getTime() + 30 * dia))
		expect(a.foiSubstituida).toBe(true)

		const b = SessaoDoApp.abrir(CLIENTE, T0).sessao
		expect(b.vigente(new Date(T0.getTime() + 30 * dia + 1))).toBe(false)
	})

	it('vigente é falso depois de revogada, mesmo dentro do prazo', () => {
		const a = SessaoDoApp.abrir(CLIENTE, T0).sessao
		a.revogar(T0)
		expect(a.vigente(T0)).toBe(false)
	})

	describe('repetição tolerada (10 min)', () => {
		const em = (ms: number) => new Date(T0.getTime() + ms)

		it('tolera até 10 min depois da seguinte nascer, se ela não foi usada (o iPhone suspende o app no meio)', () => {
			const a = SessaoDoApp.abrir(CLIENTE, T0).sessao
			const { seguinte } = a.renovar(T0)
			expect(a.toleraRepeticao(seguinte, em(5 * 60_000))).toBe(true)
			expect(a.toleraRepeticao(seguinte, em(10 * 60_000))).toBe(true)
			expect(a.toleraRepeticao(seguinte, em(10 * 60_000 + 1))).toBe(false)
		})

		it('não tolera se a seguinte já foi usada ou revogada, nem para outra sessão que não a seguinte', () => {
			const a = SessaoDoApp.abrir(CLIENTE, T0).sessao
			const { seguinte } = a.renovar(T0)
			seguinte.renovar(T0)
			expect(a.toleraRepeticao(seguinte, T0)).toBe(false)

			const b = SessaoDoApp.abrir(CLIENTE, T0).sessao
			const { seguinte: s2 } = b.renovar(T0)
			s2.revogar(T0)
			expect(b.toleraRepeticao(s2, T0)).toBe(false)

			const c = SessaoDoApp.abrir(CLIENTE, T0).sessao
			c.renovar(T0)
			expect(c.toleraRepeticao(SessaoDoApp.abrir(CLIENTE, T0).sessao, T0)).toBe(false)
		})

		it('renovar na repetição revoga a seguinte de antes e aponta para uma nova', () => {
			const a = SessaoDoApp.abrir(CLIENTE, T0).sessao
			const { seguinte } = a.renovar(T0)
			const { seguinte: nova, refreshToken } = a.renovarNaRepeticao(seguinte, em(5_000))
			expect(seguinte.vigente(em(5_000))).toBe(false)
			expect(a.seguinteId).toBe(nova.id.value)
			expect(nova.refreshHash).toBe(hashDe(refreshToken))
			expect(nova.criadaEm).toEqual(em(5_000))
		})

		it('fora da tolerância, renovar na repetição é sessão inválida', () => {
			const a = SessaoDoApp.abrir(CLIENTE, T0).sessao
			const { seguinte } = a.renovar(T0)
			expect(codigoDoErro(() => a.renovarNaRepeticao(seguinte, em(10 * 60_000 + 1_000)))).toBe(
				'SESSAO_INVALIDA',
			)
		})
	})
})
