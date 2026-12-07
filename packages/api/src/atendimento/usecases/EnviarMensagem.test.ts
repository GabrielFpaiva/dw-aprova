import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { InstagramMessenger, type MockInstagramMessenger } from '@atendimento/repositories'
import { db } from '@shared/db/drizzle'
import { mensagem } from '@shared/db/drizzle/schema'
import { eventosDe, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { asc } from 'drizzle-orm'
import { EnviarMensagem } from './EnviarMensagem'
import { ReceberMensagem } from './ReceberMensagem'

const PESSOA = '1784140000000001'
const HORA = 60 * 60_000
const LONGO = Array.from({ length: 300 }, (_, i) => `palavra${i}`).join(' ') // ~3,2 mil bytes, 4 partes

describe('EnviarMensagem', () => {
	let bed: TestBed
	let usecase: EnviarMensagem
	let receber: ReceberMensagem
	let messenger: MockInstagramMessenger

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usecase = bed.resolve(EnviarMensagem)
		receber = bed.resolve(ReceberMensagem)
		messenger = bed.resolve<MockInstagramMessenger>(InstagramMessenger)
	})

	beforeEach(async () => {
		await bed.reset()
		messenger.limpar()
		process.env.ATENDIMENTO_LIGADO = 'true'
	})

	afterEach(() => {
		delete process.env.ATENDIMENTO_LIGADO
	})

	afterAll(async () => {
		await bed.destroy()
	})

	const conversaDaPessoa = async (em = new Date()) => {
		const { conversaId } = await receber.execute({
			contato: PESSOA,
			mid: 'mid.p1',
			texto: 'oi',
			em,
			eco: false,
			anuncio: null,
		})
		return conversaId
	}
	const doBot = async () =>
		(await db.select().from(mensagem).orderBy(asc(mensagem.ordem))).filter(linha => linha.autor === 'BOT')

	it('manda em partes de até 1000 bytes, na ordem, cada uma com o message_id', async () => {
		const conversaId = await conversaDaPessoa()

		expect(await usecase.execute({ conversaId, texto: LONGO })).toEqual({ enviadas: 4 })

		expect(messenger.enviadas.map(e => e.para)).toEqual([PESSOA, PESSOA, PESSOA, PESSOA])
		for (const { texto } of messenger.enviadas) expect(Buffer.byteLength(texto)).toBeLessThanOrEqual(1000)
		expect(messenger.enviadas.map(e => e.texto).join(' ')).toBe(LONGO)
		const linhas = await doBot()
		expect(linhas.map(l => l.texto)).toEqual(messenger.enviadas.map(e => e.texto))
		expect(linhas.every(l => l.idExterno?.startsWith('mid.mock.'))).toBe(true)
		expect((await eventosDe('enviar_mensagem'))[0]?.dados).toEqual({ partes: 4 })
	})

	it('com a chave desligada, não grava nem envia', async () => {
		const conversaId = await conversaDaPessoa()
		delete process.env.ATENDIMENTO_LIGADO

		expect((await erroDe(usecase.execute({ conversaId, texto: 'oi' }))).code).toBe('ATENDIMENTO_DESLIGADO')
		expect(messenger.enviadas).toEqual([])
		expect(await doBot()).toEqual([])
	})

	it('não fala por cima de uma pessoa da DW', async () => {
		const conversaId = await conversaDaPessoa()
		await receber.execute({
			contato: PESSOA,
			mid: 'mid.e1',
			texto: 'Oi, sou da DW',
			em: new Date(),
			eco: true,
			anuncio: null,
		})

		expect((await erroDe(usecase.execute({ conversaId, texto: 'oi' }))).code).toBe('BOT_CALADO')
		expect(messenger.enviadas).toEqual([])
	})

	it('fora da janela de 24 h da Meta, não manda', async () => {
		const conversaId = await conversaDaPessoa(new Date(Date.now() - 25 * HORA))

		expect((await erroDe(usecase.execute({ conversaId, texto: 'oi' }))).code).toBe('FORA_DA_JANELA')
		expect(messenger.enviadas).toEqual([])
	})

	it('dentro da transação de outro usecase, recusa: o envio sairia antes do commit (Codex na #412)', async () => {
		const conversaId = await conversaDaPessoa()

		const erro = await erroDe(db.transaction(tx => usecase.execute({ conversaId, texto: 'oi' }, { tx })))

		expect(erro.code).toBe('ENVIO_DENTRO_DE_TRANSACAO')
		expect(messenger.enviadas).toEqual([])
		expect(await doBot()).toEqual([])
	})

	it('conversa que não existe', async () => {
		const erro = await erroDe(usecase.execute({ conversaId: crypto.randomUUID(), texto: 'oi' }))
		expect(erro.code).toBe('CONVERSA_NAO_ENCONTRADA')
	})

	it('a falha na segunda parte apaga as seguintes e deixa a segunda sem mid', async () => {
		const conversaId = await conversaDaPessoa()
		messenger.falharNa(2)

		expect((await erroDe(usecase.execute({ conversaId, texto: LONGO }))).code).toBe('FALHA_NO_ENVIO')

		expect(messenger.enviadas).toHaveLength(1)
		const linhas = await doBot()
		expect(linhas).toHaveLength(2)
		expect(linhas[0]?.idExterno).toStartWith('mid.mock.')
		expect(linhas[1]?.idExterno).toBeNull()
	})

	it('a parte que a Meta recusou é apagada junto com as seguintes: não saiu (Codex na #413)', async () => {
		const conversaId = await conversaDaPessoa()
		messenger.falharNa(2, { recusada: true })

		expect((await erroDe(usecase.execute({ conversaId, texto: LONGO }))).code).toBe('FALHA_NO_ENVIO')

		expect((await doBot()).map(l => l.texto)).toEqual(messenger.enviadas.map(e => e.texto))
		expect(messenger.enviadas).toHaveLength(1)
	})

	it('nunca entra em rota, nem ele, nem o Responder, nem o EntregarLead: agem sem sessão', () => {
		const raiz = join(import.meta.dir, '..', '..')
		const handlers = [...new Bun.Glob('*/handlers/**/*.ts').scanSync(raiz)]
		expect(handlers.length).toBeGreaterThan(10)
		const comEnvio = handlers.filter(arquivo =>
			/\b(EnviarMensagem|Responder|EntregarLead)\b/.test(readFileSync(join(raiz, arquivo), 'utf8')),
		)
		expect(comEnvio).toEqual([])
	})
})
