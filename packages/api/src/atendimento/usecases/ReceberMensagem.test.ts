import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal, EstadoConversa, MotivoDaBarra } from '@atendimento/enums'
import type { EventoDoInstagram } from '@atendimento/objects'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { ConversaRepository, MensagemRepository } from '@atendimento/repositories'
import { db } from '@shared/db/drizzle'
import { mensagem } from '@shared/db/drizzle/schema'
import { eventosDe, TABELAS, TestBed } from '@test/support'
import { ReceberMensagem } from './ReceberMensagem'

const PESSOA = '1784140000000001'
const T = new Date('2026-12-03T12:00:00Z')
const MINUTO = 60_000
const HORA = 60 * MINUTO
const em = (ms: number) => new Date(T.getTime() + ms)

const daPessoa = (extra: Partial<EventoDoInstagram> = {}): EventoDoInstagram => ({
	contato: PESSOA,
	mid: 'mid.p1',
	texto: 'oi',
	em: T,
	eco: false,
	anuncio: null,
	...extra,
})
const eco = (extra: Partial<EventoDoInstagram> = {}) =>
	daPessoa({ mid: 'mid.e1', texto: 'Olá!', eco: true, ...extra })

describe('ReceberMensagem', () => {
	let bed: TestBed
	let usecase: ReceberMensagem
	let conversas: ConversaRepository
	let mensagens: MensagemRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usecase = bed.resolve(ReceberMensagem)
		conversas = bed.resolve(ConversaRepository)
		mensagens = bed.resolve(MensagemRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		delete process.env.ATENDIMENTO_LIGADO
	})

	afterEach(() => {
		setSystemTime()
		delete process.env.ATENDIMENTO_LIGADO
	})

	afterAll(async () => {
		await bed.destroy()
	})

	const conversa = () => conversas.findByContato(Canal.INSTAGRAM, PESSOA)
	const linhas = () => db.select().from(mensagem)
	const doBot = async (texto: string, quando: Date) => {
		const existente = await conversa()
		await mensagens.registrar(
			Mensagem.criar({ conversaId: existente?.id.value ?? '', autor: AutorMensagem.BOT, texto, em: quando }),
		)
	}

	it('a primeira mensagem abre a conversa, com o anúncio, e é auditada sem conteúdo', async () => {
		const saida = await usecase.execute(daPessoa({ anuncio: { id: '120210', titulo: 'Mangabeira' } }))

		const aberta = await conversa()
		expect(saida.conversaId).toBe(aberta?.id.value ?? '')
		expect(aberta?.estado).toBe(EstadoConversa.QUALIFICANDO)
		expect([aberta?.anuncioId, aberta?.anuncioTitulo]).toEqual(['120210', 'Mangabeira'])
		const [linha] = await linhas()
		expect(linha).toMatchObject({ autor: 'PESSOA', texto: 'oi', idExterno: 'mid.p1', em: T })
		const [evento] = await eventosDe('receber_mensagem')
		expect(evento?.dados).toEqual({ autor: 'PESSOA', nova: true, estado: 'QUALIFICANDO' })
		expect(JSON.stringify(evento)).not.toContain(PESSOA)
	})

	it('a mesma mensagem de novo grava uma vez só', async () => {
		await usecase.execute(daPessoa())
		const saida = await usecase.execute(daPessoa())

		expect(await linhas()).toHaveLength(1)
		expect(saida.responder).toBe(false)
		expect((await eventosDe('receber_mensagem')).map(e => e.dados)).toContainEqual({
			autor: 'PESSOA',
			nova: false,
			estado: 'QUALIFICANDO',
		})
	})

	it('o anúncio de depois não troca o primeiro', async () => {
		await usecase.execute(daPessoa({ anuncio: { id: '1', titulo: 'Primeiro' } }))
		await usecase.execute(daPessoa({ mid: 'mid.p2', anuncio: { id: '2', titulo: 'Segundo' } }))
		expect((await conversa())?.anuncioId).toBe('1')
	})

	it('a conversa sem anúncio ganha o da mensagem que o traz', async () => {
		await usecase.execute(daPessoa())
		await usecase.execute(daPessoa({ mid: 'mid.p2', anuncio: { id: '2', titulo: 'Segundo' } }))
		expect((await conversa())?.anuncioId).toBe('2')
	})

	describe('o eco', () => {
		it('da equipe cala o bot e grava como EQUIPE', async () => {
			await usecase.execute(daPessoa())
			await usecase.execute(eco({ em: em(MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
			expect((await linhas()).map(l => l.autor).sort()).toEqual(['EQUIPE', 'PESSOA'])
		})

		it('do bot não grava nem cala, mesmo antes de o envio gravar o message_id', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(MINUTO))
			await usecase.execute(eco({ em: em(2 * MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect(await linhas()).toHaveLength(2)
			expect((await eventosDe('receber_mensagem')).at(-1)?.dados).toMatchObject({ autor: 'BOT', nova: false })
		})

		it('do bot reentregue horas depois continua do bot: a janela é pela hora da Meta', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(MINUTO))
			setSystemTime(em(6 * HORA))
			await usecase.execute(eco({ em: em(2 * MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
		})

		it('com o texto do bot, mas 6 minutos depois, é da equipe', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(MINUTO))
			await usecase.execute(eco({ em: em(7 * MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('da equipe que chega atrasado não casa com o bot que escreveu depois dele', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(3 * MINUTO))
			await usecase.execute(eco({ em: em(MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('repetido não muda nada', async () => {
			await usecase.execute(daPessoa())
			await usecase.execute(eco({ em: em(MINUTO) }))
			const saida = await usecase.execute(eco({ em: em(MINUTO) }))

			expect(await linhas()).toHaveLength(2)
			expect(saida.responder).toBe(false)
		})

		it('de quem a equipe chamou primeiro abre a conversa com uma pessoa', async () => {
			await usecase.execute(eco())
			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('a pessoa que escreve 24 h depois da equipe volta ao bot (D-20)', async () => {
			process.env.ATENDIMENTO_LIGADO = 'true'
			await usecase.execute(daPessoa())
			await usecase.execute(eco({ em: em(MINUTO) }))
			const saida = await usecase.execute(daPessoa({ mid: 'mid.p2', em: em(MINUTO + 24 * HORA) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect(saida.responder).toBe(true)
		})
	})

	describe('chave geral', () => {
		it('desligada, grava e não responde', async () => {
			const saida = await usecase.execute(daPessoa())
			expect(saida.responder).toBe(false)
			expect(await linhas()).toHaveLength(1)
		})

		it('ligada, responde a mensagem nova da pessoa', async () => {
			process.env.ATENDIMENTO_LIGADO = 'true'
			expect((await usecase.execute(daPessoa())).responder).toBe(true)
		})

		it('ligada, responde a barrada que escreve de novo, que volta a qualificar (D-24)', async () => {
			process.env.ATENDIMENTO_LIGADO = 'true'
			await usecase.execute(daPessoa())
			const aberta = await conversa()
			if (!aberta) throw new Error('sem conversa')
			aberta.barrada(MotivoDaBarra.SO_OLHANDO)
			await conversas.save(aberta)

			const saida = await usecase.execute(daPessoa({ mid: 'mid.p2', texto: 'quero comprar', em: em(MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect(saida.responder).toBe(true)
		})

		it('ligada, não responde quem está com uma pessoa', async () => {
			process.env.ATENDIMENTO_LIGADO = 'true'
			await usecase.execute(eco())
			expect((await usecase.execute(daPessoa({ em: em(MINUTO) }))).responder).toBe(false)
		})
	})
})
