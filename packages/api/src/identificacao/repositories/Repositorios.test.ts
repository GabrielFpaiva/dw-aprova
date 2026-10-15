import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { CLIENTE_ID, semearCliente, TABELAS, truncar } from '@test/support'
import { DesafioDeIdentificacao, SessaoDoApp } from '../entities'
import { hashDe } from '../objects'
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
			})
			d.enviarCodigo('123456', T0)
			await desafios.save(d)
			const lido = await db.transaction(tx => desafios.findByIdForUpdate(d.id.value, tx))
			expect(lido?.props()).toEqual(d.props())
			expect(await desafios.enviosDesde(hashDe('52998224725'), new Date(T0.getTime() - 1))).toBe(1)
			expect(await desafios.enviosDesde(hashDe('52998224725'), new Date(T0.getTime() + 1))).toBe(0)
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
