// packages/api/src/identificacao/usecases/RenovarSessao.test.ts
import 'reflect-metadata'
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
	spyOn,
} from 'bun:test'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { DADOS_POR_ACAO } from '@shared/auditoria/acoes'
import { verificarTokenDeCliente } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { sessaoDoApp } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { RenovarSessao } from './RenovarSessao'

/** Passa da tolerância da repetição (10 min): o reuso volta a ser alarme. */
const passarDaTolerancia = () => setSystemTime(new Date(Date.now() + 10 * 60_000 + 1_000))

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

	afterEach(() => {
		setSystemTime()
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
		passarDaTolerancia()
		expect(await codigoDo(renovar.execute({ refreshToken: antigo }, {}))).toBe('SESSAO_INVALIDA')
		expect(await codigoDo(renovar.execute({ refreshToken: novo }, {}))).toBe('SESSAO_INVALIDA')
	})

	it('o mesmo refresh duas vezes em paralelo: as duas renovam, e só o último par vale', async () => {
		const r = await aberta()
		const [a, b] = await Promise.all([
			renovar.execute({ refreshToken: r }, {}),
			renovar.execute({ refreshToken: r }, {}),
		])
		const vale = await Promise.all(
			[a, b].map(
				async x => (await codigoDo(renovar.execute({ refreshToken: x.refreshToken }, {}))) === undefined,
			),
		)
		expect(vale.filter(Boolean)).toHaveLength(1)
	})

	describe('repetição em até 10 minutos (a resposta se perdeu, o iPhone suspendeu o app)', () => {
		it('ganha um par novo, a seguinte de antes cai, e as outras sessões seguem', async () => {
			const outroAparelho = await aberta()
			const antigo = await aberta()
			const perdida = await renovar.execute({ refreshToken: antigo }, {})
			setSystemTime(new Date(Date.now() + 5 * 60_000))
			const alarmes = spyOn(console, 'warn').mockImplementation(() => {})
			try {
				const repetida = await renovar.execute({ refreshToken: antigo }, {})
				expect(await verificarTokenDeCliente(repetida.token)).toBe(CLIENTE_ID)
				expect(alarmes).not.toHaveBeenCalled()
				expect(await codigoDo(renovar.execute({ refreshToken: perdida.refreshToken }, {}))).toBe(
					'SESSAO_INVALIDA',
				)
				expect(await codigoDo(renovar.execute({ refreshToken: repetida.refreshToken }, {}))).toBeUndefined()
				expect(await codigoDo(renovar.execute({ refreshToken: outroAparelho }, {}))).toBeUndefined()
			} finally {
				alarmes.mockRestore()
			}
			const eventos = await eventosDe('renovar_sessao')
			expect(eventos.filter(e => (e.dados as { repetida?: true }).repetida)).toHaveLength(1)
			expect(eventos.filter(e => 'revogadas' in (e.dados as object))).toHaveLength(0)
		})

		it('se a seguinte já foi usada, a repetição é alarme mesmo dentro dos 10 minutos', async () => {
			const antigo = await aberta()
			const { refreshToken: seguinte } = await renovar.execute({ refreshToken: antigo }, {})
			const { refreshToken: atual } = await renovar.execute({ refreshToken: seguinte }, {})
			expect(await codigoDo(renovar.execute({ refreshToken: antigo }, {}))).toBe('SESSAO_INVALIDA')
			expect(await codigoDo(renovar.execute({ refreshToken: atual }, {}))).toBe('SESSAO_INVALIDA')
		})

		it('aos 31 segundos já é alarme', async () => {
			const antigo = await aberta()
			const { refreshToken: novo } = await renovar.execute({ refreshToken: antigo }, {})
			passarDaTolerancia()
			expect(await codigoDo(renovar.execute({ refreshToken: antigo }, {}))).toBe('SESSAO_INVALIDA')
			expect(await codigoDo(renovar.execute({ refreshToken: novo }, {}))).toBe('SESSAO_INVALIDA')
		})
	})

	it('renovar apaga as sessões vencidas do cliente: a tabela não só cresce', async () => {
		const longe = new Date(Date.now() - 31 * 24 * 60 * 60_000)
		await sessoes.save(SessaoDoApp.abrir(CLIENTE_ID, longe).sessao)
		await renovar.execute({ refreshToken: await aberta() }, {})
		const linhas = await db.select().from(sessaoDoApp)
		expect(linhas).toHaveLength(2)
		expect(linhas.every(l => l.expiraEm > new Date())).toBe(true)
	})

	it('refresh desconhecido é SESSAO_INVALIDA', async () => {
		expect(await codigoDo(renovar.execute({ refreshToken: 'x'.repeat(43) }, {}))).toBe('SESSAO_INVALIDA')
	})

	describe('reuso de um refresh já substituído', () => {
		it('derruba todas as sessões do cliente, inclusive as de outros aparelhos, e deixa um evento', async () => {
			const outroAparelho = await aberta()
			const antigo = await aberta()
			await renovar.execute({ refreshToken: antigo }, {})
			passarDaTolerancia()
			expect(await codigoDo(renovar.execute({ refreshToken: antigo }, {}))).toBe('SESSAO_INVALIDA')
			expect(await codigoDo(renovar.execute({ refreshToken: outroAparelho }, {}))).toBe('SESSAO_INVALIDA')
			const eventos = await eventosDe('renovar_sessao')
			const revogou = eventos.filter(e => 'revogadas' in (e.dados as object))
			expect(revogou).toHaveLength(1)
			expect(revogou[0]?.dados).toEqual({ revogadas: 3 })
		})

		it('o mesmo refresh velho uma segunda vez é só SESSAO_INVALIDA: sem evento novo, sem alarme', async () => {
			const antigo = await aberta()
			await renovar.execute({ refreshToken: antigo }, {})
			passarDaTolerancia()
			await codigoDo(renovar.execute({ refreshToken: antigo }, {}))
			const antes = (await eventosDe('renovar_sessao')).length
			const alarmes = spyOn(console, 'warn').mockImplementation(() => {})
			try {
				expect(await codigoDo(renovar.execute({ refreshToken: antigo }, {}))).toBe('SESSAO_INVALIDA')
				expect(alarmes).not.toHaveBeenCalled()
			} finally {
				alarmes.mockRestore()
			}
			expect(await eventosDe('renovar_sessao')).toHaveLength(antes)
		})

		it('um refresh substituído que já venceu é SESSAO_INVALIDA e não derruba as outras sessões', async () => {
			const longe = new Date(Date.now() - 40 * 24 * 60 * 60_000)
			const { sessao, refreshToken: velho } = SessaoDoApp.abrir(CLIENTE_ID, longe)
			sessao.renovar(new Date(longe.getTime() + 24 * 60 * 60_000))
			await sessoes.save(sessao)
			const irma = await aberta()

			expect(await codigoDo(renovar.execute({ refreshToken: velho }, {}))).toBe('SESSAO_INVALIDA')
			expect(await eventosDe('renovar_sessao')).toHaveLength(0)
			const r = await renovar.execute({ refreshToken: irma }, {})
			expect(await verificarTokenDeCliente(r.token)).toBe(CLIENTE_ID)
		})
	})

	it('o formato do evento exige exatamente um de sessaoId ou revogadas', () => {
		const formato = DADOS_POR_ACAO.renovar_sessao.strict()
		expect(formato.safeParse({ sessaoId: 'a' }).success).toBe(true)
		expect(formato.safeParse({ revogadas: 2 }).success).toBe(true)
		expect(formato.safeParse({}).success).toBe(false)
		expect(formato.safeParse({ sessaoId: 'a', revogadas: 2 }).success).toBe(false)
		expect(formato.safeParse({ sessaoId: 'a', repetida: true }).success).toBe(true)
		expect(formato.safeParse({ revogadas: 2, repetida: true }).success).toBe(false)
	})
})
