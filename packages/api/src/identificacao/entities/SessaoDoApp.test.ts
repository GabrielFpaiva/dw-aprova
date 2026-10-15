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
})
