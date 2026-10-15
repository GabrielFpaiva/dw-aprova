// packages/api/src/identificacao/usecases/RenovarSessao.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { verificarTokenDeCliente } from '@shared/auth'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { RenovarSessao } from './RenovarSessao'

const codigoDo = async (p: Promise<unknown>) =>
	((await tryCatchAsync(() => p)).error as { code?: string } | null)?.code

describe('RenovarSessao', () => {
	let bed: TestBed
	let renovar: RenovarSessao
	let sessoes: SessaoRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		renovar = bed.resolve(RenovarSessao)
		sessoes = bed.resolve(SessaoRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	async function aberta() {
		const { sessao, refreshToken } = SessaoDoApp.abrir(CLIENTE_ID, new Date())
		await sessoes.save(sessao)
		return refreshToken
	}

	it('renova: token novo do mesmo cliente e refresh trocado', async () => {
		const r = await renovar.execute({ refreshToken: await aberta() }, {})
		expect(await verificarTokenDeCliente(r.token)).toBe(CLIENTE_ID)
		const r2 = await renovar.execute({ refreshToken: r.refreshToken }, {})
		expect(r2.refreshToken).not.toBe(r.refreshToken)
	})

	it('o refresh antigo usado de novo é SESSAO_INVALIDA e derruba o novo também', async () => {
		const antigo = await aberta()
		const { refreshToken: novo } = await renovar.execute({ refreshToken: antigo }, {})
		expect(await codigoDo(renovar.execute({ refreshToken: antigo }, {}))).toBe('SESSAO_INVALIDA')
		expect(await codigoDo(renovar.execute({ refreshToken: novo }, {}))).toBe('SESSAO_INVALIDA')
	})

	it('o mesmo refresh duas vezes em paralelo: um passa, o outro derruba tudo', async () => {
		const r = await aberta()
		const resultados = await Promise.allSettled([
			renovar.execute({ refreshToken: r }, {}),
			renovar.execute({ refreshToken: r }, {}),
		])
		expect(resultados.filter(x => x.status === 'fulfilled')).toHaveLength(1)
		const ok = resultados.find(x => x.status === 'fulfilled') as PromiseFulfilledResult<{
			refreshToken: string
		}>
		expect(await codigoDo(renovar.execute({ refreshToken: ok.value.refreshToken }, {}))).toBe(
			'SESSAO_INVALIDA',
		)
	})

	it('refresh desconhecido é SESSAO_INVALIDA', async () => {
		expect(await codigoDo(renovar.execute({ refreshToken: 'x'.repeat(43) }, {}))).toBe('SESSAO_INVALIDA')
	})
})
