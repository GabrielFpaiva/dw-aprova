import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { CLIENTE_ID, semearCliente, TABELAS, truncar } from '@test/support'
import { DesafioDeIdentificacao, SessaoDoApp } from '../entities'
import { hashDe, TERMOS_VIGENTES } from '../objects'
import {
	type DesafioRepository,
	DrizzleDesafioRepository,
	DrizzleSessaoRepository,
	MockDesafioRepository,
	MockSessaoRepository,
	type SessaoRepository,
} from './index'

const T0 = new Date('2026-10-15T12:00:00Z')

for (const [nome, criar] of [
	['mock', () => [new MockDesafioRepository(), new MockSessaoRepository()] as const],
	['drizzle', () => [new DrizzleDesafioRepository(), new DrizzleSessaoRepository()] as const],
] as const) {
	describe(`repositórios da identificação · ${nome}`, () => {
		let desafios: DesafioRepository
		let sessoes: SessaoRepository

		beforeEach(async () => {
			await truncar(TABELAS)
			await semearCliente()
			;[desafios, sessoes] = criar()
		})
		afterAll(() => truncar(TABELAS))

		it('o desafio volta igual e conta os envios por CPF desde uma data', async () => {
			const d = DesafioDeIdentificacao.abrir({
				cpf: '52998224725',
				clienteId: null,
				destino: 'm@x.com',
				agora: T0,
				termosVersao: TERMOS_VIGENTES,
			})
			d.enviarCodigo('123456', T0)
			await desafios.save(d)
			await db.transaction(tx => desafios.registrarEnvio(d, T0, tx))
			const lido = await db.transaction(tx => desafios.findByIdForUpdate(d.id.value, tx))
			expect(lido?.props()).toEqual(d.props())
			expect(lido?.aceite?.versao).toBe(TERMOS_VIGENTES)
			expect(await desafios.enviosDesde(hashDe('52998224725'), new Date(T0.getTime() - 1))).toBe(1)
			expect(await desafios.enviosDesde(hashDe('52998224725'), new Date(T0.getTime() + 1))).toBe(0)
		})

		it('conta cada envio pela própria hora: reenvios aos 0, 9 e 18 minutos, aos 61 só contam dois', async () => {
			const minuto = (m: number) => new Date(T0.getTime() + m * 60_000)
			const d = DesafioDeIdentificacao.abrir({
				cpf: '52998224725',
				clienteId: null,
				destino: 'm@x.com',
				agora: T0,
				termosVersao: TERMOS_VIGENTES,
			})
			for (const m of [0, 9, 18]) {
				d.enviarCodigo('123456', minuto(m))
				await desafios.save(d)
				await db.transaction(tx => desafios.registrarEnvio(d, minuto(m), tx))
			}
			expect(await desafios.enviosDesde(hashDe('52998224725'), minuto(61 - 60))).toBe(2)
		})

		it('apagar as vencidas do cliente tira só as que passaram do prazo', async () => {
			const velha = SessaoDoApp.abrir(CLIENTE_ID, new Date(T0.getTime() - 31 * 24 * 60 * 60_000))
			const viva = SessaoDoApp.abrir(CLIENTE_ID, T0)
			await sessoes.save(velha.sessao)
			await sessoes.save(viva.sessao)
			expect(await sessoes.apagarVencidasDoCliente(CLIENTE_ID, T0)).toBe(1)
			const sobrou = await db.transaction(tx =>
				sessoes.findByRefreshHashForUpdate(hashDe(viva.refreshToken), tx),
			)
			expect(sobrou?.id.value).toBe(viva.sessao.id.value)
			const foi = await db.transaction(tx =>
				sessoes.findByRefreshHashForUpdate(hashDe(velha.refreshToken), tx),
			)
			expect(foi).toBeNull()
		})

		it('a sessão volta pelo hash, e revogar do cliente derruba as vivas', async () => {
			const { sessao, refreshToken } = SessaoDoApp.abrir(CLIENTE_ID, T0)
			await sessoes.save(sessao)
			const lida = await db.transaction(tx => sessoes.findByRefreshHashForUpdate(hashDe(refreshToken), tx))
			expect(lida?.props()).toEqual(sessao.props())
			expect(await sessoes.revogarDoCliente(CLIENTE_ID, T0)).toBe(1)
			expect(await sessoes.revogarDoCliente(CLIENTE_ID, T0)).toBe(0)
		})
	})
}
