import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { chaveDaDuda, conversa, mensagem } from '@shared/db/drizzle/schema'
import { ADMIN_ID, CORRETOR_ID, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { DudaDoGerente } from './DudaDoGerente'
import { EsteiraDoGerente } from './EsteiraDoGerente'

const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-12-28T15:00:00Z')
const ha = (minutos: number) => new Date(AGORA.getTime() - minutos * 60_000)
const HORAS = 60

type Fala = [autor: 'PESSOA' | 'BOT' | 'EQUIPE', em: Date]
let contato = 0
const criarConversa = async (falas: Fala[], dados: Partial<typeof conversa.$inferInsert> = {}) => {
	const [linha] = await db
		.insert(conversa)
		.values({
			id: randomUUID(),
			canal: 'INSTAGRAM',
			contato: String(++contato),
			estado: 'QUALIFICANDO',
			...dados,
		})
		.returning()
	// uma a uma: a `ordem` é a de gravação
	for (const [autor, em] of falas)
		await db
			.insert(mensagem)
			.values({ id: randomUUID(), conversaId: linha!.id, autor, texto: 'segredo da pessoa', em })
	return linha!.id
}

describe('hub · aba Duda', () => {
	let bed: TestBed
	const ler = (entrada: object = {}, ctx: object = gerente) =>
		bed.resolve<DudaDoGerente>(DudaDoGerente).execute(entrada, ctx)
	const esteira = (entrada: object = {}) =>
		bed.resolve<EsteiraDoGerente>(EsteiraDoGerente).execute(entrada, gerente)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		process.env.ATENDIMENTO_LIGADO = 'true'
	})
	afterEach(() => {
		delete process.env.ATENDIMENTO_LIGADO
	})
	afterAll(() => bed.destroy())

	it('só o Direct em que a Duda respondeu: nem a gravada em silêncio nem o chat', async () => {
		await criarConversa([
			['PESSOA', ha(10)],
			['BOT', ha(9)],
		])
		await criarConversa([['PESSOA', ha(10)]])
		await criarConversa(
			[
				['PESSOA', ha(10)],
				['BOT', ha(9)],
			],
			{ canal: 'SITE' },
		)
		const saida = await ler()
		expect(saida).toMatchObject({ mes: '2026-12', conversas: 1, primeiraRespostaSegundos: 60 })
	})

	it('a rodada abre na primeira mensagem sem fala da DW, até uma hora antes', async () => {
		// a de dois dias antes veio com a Duda desligada: não conta como espera
		await criarConversa([
			['PESSOA', ha(48 * HORAS)],
			['PESSOA', ha(12)],
			['PESSOA', ha(11)],
			['BOT', ha(10)],
		])
		expect((await ler()).primeiraRespostaSegundos).toBe(120)
	})

	it('a fala da equipe no meio fecha a rodada', async () => {
		await criarConversa([
			['PESSOA', ha(30)],
			['EQUIPE', ha(20)],
			['PESSOA', ha(11)],
			['BOT', ha(10)],
		])
		expect((await ler()).primeiraRespostaSegundos).toBe(60)
	})

	it('sem nenhuma na última hora, vale a última antes da resposta', async () => {
		await criarConversa([
			['PESSOA', ha(300)],
			['PESSOA', ha(130)],
			['BOT', ha(10)],
		])
		expect((await ler()).primeiraRespostaSegundos).toBe(120 * 60)
	})

	it('o envio recusado pela Meta não tira da lista quem foi passado à equipe', async () => {
		// a recusa apaga as mensagens da Duda; o chamado fica
		const id = await criarConversa([['PESSOA', ha(10)]], {
			estado: 'COM_PESSOA',
			comPessoaDesde: ha(9),
			chamadoEm: ha(9),
			chamadoMotivo: 'Quis negociar',
		})
		const saida = await ler()
		expect(saida.esperando.map(e => e.id)).toEqual([id])
		// sem resposta dela, não entra nos números
		expect(saida.conversas).toBe(0)
		const { colunas } = await esteira()
		expect(colunas.DUDA.cartoes.map(c => c.id)).toEqual([id])
	})

	it('quem espera, com o motivo e o @, e nada do que a pessoa escreveu nem do telefone', async () => {
		const id = await criarConversa(
			[
				['PESSOA', ha(10)],
				['BOT', ha(9)],
			],
			{
				estado: 'COM_PESSOA',
				comPessoaDesde: ha(9),
				chamadoEm: ha(9),
				chamadoMotivo: 'Quis negociar o valor da entrada',
				perfilUsername: 'renata.l',
				nome: 'Renata',
				telefone: '83999990000',
			},
		)
		const saida = await ler()
		expect(saida.esperando).toEqual([
			{
				id,
				nome: 'Renata',
				username: 'renata.l',
				motivo: 'Quis negociar o valor da entrada',
				desde: ha(9),
			},
		])
		expect(saida.desfechos.COM_A_EQUIPE).toBe(1)
		expect(JSON.stringify(saida)).not.toMatch(/segredo|83999990000/)
	})

	it('diz as duas chaves, a da gerente e a do servidor', async () => {
		expect(await ler()).toMatchObject({ ligada: true, ligadaNoServidor: true })
		await db.insert(chaveDaDuda).values({ id: 1, ligada: false })
		delete process.env.ATENDIMENTO_LIGADO
		expect(await ler()).toMatchObject({ ligada: false, ligadaNoServidor: false })
	})

	it('só a gerente lê; mês no futuro ou torto é recusado', async () => {
		expect((await erroDe(ler({}, corretor))).code).toBe('NAO_AUTORIZADO')
		for (const mes of ['2027-01', '2026-13', 'x']) expect(await erroDe(ler({ mes }))).toBeInstanceOf(ZodError)
	})

	it('a esteira conta as mesmas conversas, e o filtro de corretor zera a coluna', async () => {
		await criarConversa(
			[
				['PESSOA', ha(10)],
				['BOT', ha(9)],
			],
			{ rendaCentavos: 300_000, nome: 'Bia' },
		)
		// parou de responder: conta no mês, e não na coluna
		await criarConversa([
			['PESSOA', ha(50 * HORAS)],
			['BOT', ha(50 * HORAS - 1)],
		])
		const saida = await esteira()
		expect(saida.dudaRespondeEm).toBe(60)
		expect(saida.colunas.DUDA).toMatchObject({ agora: 1, noMes: 2, parados: 0 })
		expect(saida.colunas.DUDA.cartoes[0]).toMatchObject({
			nome: 'Bia',
			motivo: 'CONVERSANDO',
			quantidade: 2,
			corretor: null,
			podeEnviar: false,
		})
		expect((await esteira({ corretor: CORRETOR_ID })).colunas.DUDA).toMatchObject({ agora: 0, noMes: 0 })
		expect((await esteira({ canal: 'SITE' })).colunas.DUDA).toMatchObject({ agora: 0, noMes: 0 })
	})
})
