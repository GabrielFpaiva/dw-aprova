import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { emitirTokenDeCliente, verificarClienteDaSessao } from '@shared/auth'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { EncerrarSessao } from './EncerrarSessao'
import { RenovarSessao } from './RenovarSessao'

const codigoDo = async (p: Promise<unknown>) =>
	((await tryCatchAsync(() => p)).error as { code?: string } | null)?.code

describe('EncerrarSessao', () => {
	let bed: TestBed
	let encerrar: EncerrarSessao
	let renovar: RenovarSessao
	let sessoes: SessaoRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		encerrar = bed.resolve(EncerrarSessao)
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
		return { refreshToken, sessaoId: sessao.id.value }
	}

	it('encerra a sessão daquele refresh, que não renova mais, e audita', async () => {
		const { refreshToken } = await aberta()
		expect(await encerrar.execute({ refreshToken }, {})).toEqual({ encerrada: true })
		expect(await codigoDo(renovar.execute({ refreshToken }, {}))).toBe('SESSAO_INVALIDA')
		const [evento] = await eventosDe('encerrar_sessao')
		expect(evento?.clienteId).toBe(CLIENTE_ID)
	})

	it('o token curto que saiu dela também cai, sem esperar vencer', async () => {
		const { refreshToken, sessaoId } = await aberta()
		const { token } = await emitirTokenDeCliente(CLIENTE_ID, sessaoId)
		expect(await verificarClienteDaSessao(token)).toBe(CLIENTE_ID)
		await encerrar.execute({ refreshToken }, {})
		expect(await codigoDo(verificarClienteDaSessao(token))).toBe('NAO_AUTENTICADO')
	})

	it('a outra sessão do mesmo cliente (outro aparelho) segue viva', async () => {
		const deste = await aberta()
		const doOutro = await aberta()
		await encerrar.execute({ refreshToken: deste.refreshToken }, {})
		expect((await renovar.execute({ refreshToken: doOutro.refreshToken }, {})).token).toBeString()
	})

	it('refresh desconhecido, ou já encerrado: SESSAO_INVALIDA, sem alarme (R1)', async () => {
		expect(await codigoDo(encerrar.execute({ refreshToken: 'x'.repeat(43) }, {}))).toBe('SESSAO_INVALIDA')
		const { refreshToken } = await aberta()
		await encerrar.execute({ refreshToken }, {})
		expect(await codigoDo(encerrar.execute({ refreshToken }, {}))).toBe('SESSAO_INVALIDA')
		expect(await eventosDe('renovar_sessao')).toHaveLength(0)
		expect(await eventosDe('encerrar_sessao')).toHaveLength(1)
	})

	it('o refresh já substituído por uma renovação não encerra nada (R1)', async () => {
		const { refreshToken: velho } = await aberta()
		const { refreshToken: novo } = await renovar.execute({ refreshToken: velho }, {})
		expect(await codigoDo(encerrar.execute({ refreshToken: velho }, {}))).toBe('SESSAO_INVALIDA')
		expect((await renovar.execute({ refreshToken: novo }, {})).token).toBeString()
	})
})
