import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal, EstadoConversa, MotivoDaBarra } from '@atendimento/enums'
import type { EventoDoInstagram } from '@atendimento/objects'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { ConversaRepository, MensagemRepository } from '@atendimento/repositories'
import { db } from '@shared/db/drizzle'
import { chaveDaDuda, mensagem } from '@shared/db/drizzle/schema'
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
		delete process.env.ATENDIMENTO_SO_ANUNCIO
	})

	afterAll(async () => {
		await bed.destroy()
	})

	const conversa = () => conversas.findByContato(Canal.INSTAGRAM, PESSOA)
	const linhas = () => db.select().from(mensagem)
	/** Grava a mensagem do bot como o envio grava: ainda sem o `message_id`. */
	const doBot = async (texto: string, quando: Date) => {
		const existente = await conversa()
		const enviando = Mensagem.criar({
			conversaId: existente?.id.value ?? '',
			autor: AutorMensagem.BOT,
			texto,
			em: quando,
		})
		await mensagens.registrar(enviando)
		return enviando.id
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

		it('com o texto do bot, mas 3 minutos depois, é da equipe', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(MINUTO))
			await usecase.execute(eco({ em: em(4 * MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('da equipe que chega atrasado não casa com o bot que escreveu depois dele', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(3 * MINUTO))
			await usecase.execute(eco({ em: em(MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('do bot antes da resposta do envio: casa pelo texto, e a reentrega casa pelo mid (D-25)', async () => {
			await usecase.execute(daPessoa())
			const id = await doBot('Olá!', em(MINUTO))
			await usecase.execute(eco({ mid: 'mid.eco', em: em(MINUTO) }))
			await mensagens.confirmarEnvio(id, 'mid.resposta')
			await usecase.execute(eco({ mid: 'mid.eco', em: em(MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect(await linhas()).toHaveLength(2)
		})

		it('do bot com o mid igual ao message_id gravado, seja qual for o texto', async () => {
			await usecase.execute(daPessoa())
			await mensagens.confirmarEnvio(await doBot('Olá!', em(MINUTO)), 'mid.igual')
			await usecase.execute(eco({ mid: 'mid.igual', texto: 'Olá (reescrito)', em: em(9 * MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect((await eventosDe('receber_mensagem')).at(-1)?.dados).toMatchObject({ autor: 'BOT', nova: false })
		})

		it('do bot com mid diferente do message_id e o mesmo texto, fora os espaços', async () => {
			await usecase.execute(daPessoa())
			await mensagens.confirmarEnvio(await doBot('Olá!\n\nTudo  bem?', em(MINUTO)), 'mid.resposta')
			await usecase.execute(eco({ mid: 'mid.outro', texto: 'Olá! Tudo bem?', em: em(MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
		})

		it('cada mensagem do bot casa com um eco só: a equipe repetindo o texto dele é a equipe', async () => {
			await usecase.execute(daPessoa())
			await mensagens.confirmarEnvio(await doBot('Olá!', em(MINUTO)), 'mid.resposta')
			await usecase.execute(eco({ mid: 'mid.resposta', em: em(MINUTO) }))
			await usecase.execute(eco({ mid: 'mid.equipe', em: em(MINUTO + 30_000) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('o que já casou pelo texto também não casa de novo', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(MINUTO))
			await usecase.execute(eco({ mid: 'mid.eco', em: em(MINUTO) }))
			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
			await usecase.execute(eco({ mid: 'mid.equipe', em: em(MINUTO + 30_000) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('o eco da equipe reentregue não gasta a vez do eco do bot com o mesmo texto', async () => {
			await usecase.execute(daPessoa())
			await usecase.execute(eco({ mid: 'mid.equipe', em: em(MINUTO) }))
			const id = await doBot('Olá!', em(MINUTO + 30_000))
			await usecase.execute(eco({ mid: 'mid.equipe', em: em(MINUTO) }))

			expect(
				(await mensagens.doBotSemEco((await conversa())?.id.value ?? '', T, em(HORA))).map(m => m.id),
			).toEqual([id])
		})

		it('duas mensagens iguais do bot casam com dois ecos', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(MINUTO))
			await doBot('Olá!', em(MINUTO))
			await usecase.execute(eco({ mid: 'mid.e1', em: em(MINUTO) }))
			await usecase.execute(eco({ mid: 'mid.e2', em: em(MINUTO) }))

			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
		})

		it('da equipe com outro texto, logo depois do bot, é da equipe', async () => {
			await usecase.execute(daPessoa())
			await doBot('Olá!', em(MINUTO))
			await usecase.execute(eco({ texto: 'Oi, aqui é a Ana', em: em(MINUTO + 5000) }))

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

	describe('a chave da gerente (130.5)', () => {
		beforeEach(() => {
			process.env.ATENDIMENTO_LIGADO = 'true'
		})

		it('desligada, a mensagem seguinte é gravada e não respondida; religada, volta', async () => {
			await db.insert(chaveDaDuda).values({ id: 1, ligada: false })
			expect((await usecase.execute(daPessoa())).responder).toBe(false)
			expect(await linhas()).toHaveLength(1)
			await db.update(chaveDaDuda).set({ ligada: true })
			expect((await usecase.execute(daPessoa({ mid: 'mid.p2', em: em(MINUTO) }))).responder).toBe(true)
		})

		it('ligada, não vence a variável do servidor', async () => {
			delete process.env.ATENDIMENTO_LIGADO
			await db.insert(chaveDaDuda).values({ id: 1, ligada: true })
			expect((await usecase.execute(daPessoa())).responder).toBe(false)
		})
	})

	describe('só quem veio de anúncio (D-37)', () => {
		const ANUNCIO = { id: '120210', titulo: 'Mangabeira' }

		beforeEach(() => {
			process.env.ATENDIMENTO_LIGADO = 'true'
			process.env.ATENDIMENTO_SO_ANUNCIO = 'true'
		})

		it('sem anúncio, grava e não responde', async () => {
			expect((await usecase.execute(daPessoa())).responder).toBe(false)
			expect(await linhas()).toHaveLength(1)
		})

		it('com anúncio, responde essa mensagem e as seguintes, que chegam sem ele', async () => {
			expect((await usecase.execute(daPessoa({ anuncio: ANUNCIO }))).responder).toBe(true)
			expect((await usecase.execute(daPessoa({ mid: 'mid.p2', em: em(MINUTO) }))).responder).toBe(true)
		})

		it('quem já tinha escrito sem anúncio passa a ser atendido quando clica em um', async () => {
			await usecase.execute(daPessoa())
			const saida = await usecase.execute(daPessoa({ mid: 'mid.p2', em: em(MINUTO), anuncio: ANUNCIO }))
			expect(saida.responder).toBe(true)
		})

		it('com a chave geral desligada, não responde nem quem veio de anúncio', async () => {
			delete process.env.ATENDIMENTO_LIGADO
			expect((await usecase.execute(daPessoa({ anuncio: ANUNCIO }))).responder).toBe(false)
		})
	})
})
