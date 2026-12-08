import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal } from '@atendimento/enums'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { TABELAS, TestBed } from '@test/support'
import { ConversaRepository } from './ConversaRepository'
import { MensagemRepository } from './MensagemRepository'
import { MockMensagemRepository } from './MockMensagemRepository'

const T = new Date('2026-12-03T12:00:00Z')

type Montado = { repo: MensagemRepository; conversaId: string; abrirOutra: () => Promise<string> }

const contrato = (nome: string, criar: () => Promise<Montado>) =>
	describe(nome, () => {
		let repo: MensagemRepository
		let conversaId: string
		let abrirOutra: () => Promise<string>

		beforeEach(async () => {
			;({ repo, conversaId, abrirOutra } = await criar())
		})

		const mensagem = (texto: string, idExterno: string | null = null, autor = AutorMensagem.PESSOA) =>
			Mensagem.criar({ conversaId, autor, texto, idExterno, em: T })

		it('a reentrega do mesmo mid grava uma vez', async () => {
			expect(await repo.registrar(mensagem('oi', 'mid.1'))).toBe(true)
			expect(await repo.registrar(mensagem('oi', 'mid.1'))).toBe(false)
			expect(await repo.recentes(conversaId, 10)).toHaveLength(1)
		})

		it('sem mid, grava todas', async () => {
			expect(await repo.registrar(mensagem('a', null, AutorMensagem.BOT))).toBe(true)
			expect(await repo.registrar(mensagem('b', null, AutorMensagem.BOT))).toBe(true)
			expect(await repo.recentes(conversaId, 10)).toHaveLength(2)
		})

		it('o mid longo da Meta cabe', async () => {
			expect(await repo.registrar(mensagem('oi', 'aWdfZAG1faXRlbToxOklHTWVzc2FnZA'.repeat(12)))).toBe(true)
		})

		it('limite zero não devolve nada', async () => {
			await repo.registrar(mensagem('um'))
			expect(await repo.recentes(conversaId, 0)).toEqual([])
		})

		it('as do bot sem eco no intervalo, na ordem, e só desta conversa', async () => {
			const [um, dois] = ['um', 'dois'].map(texto => mensagem(texto, null, AutorMensagem.BOT))
			if (!um || !dois) throw new Error('sem mensagens')
			await repo.registrar(um)
			await repo.registrar(dois)
			await repo.registrar(mensagem('da pessoa'))
			const textos = async (id: string, de: Date, ate: Date) =>
				(await repo.doBotSemEco(id, de, ate)).map(m => m.texto)
			const depois = new Date(T.getTime() + 60_000)

			expect(await textos(conversaId, T, T)).toEqual(['um', 'dois'])
			expect(await textos(conversaId, depois, depois)).toEqual([])
			expect(await textos(crypto.randomUUID(), T, T)).toEqual([])
			await repo.casarComEco(um.id, 'mid.eco')
			expect(await textos(conversaId, T, T)).toEqual(['dois'])
		})

		it('acha a mensagem pelo mid: o message_id, o do eco casado ou o da equipe', async () => {
			const doBot = mensagem('oi', null, AutorMensagem.BOT)
			const daEquipe = mensagem('oi', 'mid.equipe', AutorMensagem.EQUIPE)
			await repo.registrar(doBot)
			await repo.registrar(daEquipe)
			expect(await repo.peloMid(conversaId, 'mid.resposta')).toBeNull()
			await repo.confirmarEnvio(doBot.id, 'mid.resposta')
			await repo.casarComEco(doBot.id, 'mid.eco')
			await repo.casarComEco(doBot.id, 'mid.outro')

			const achada = { id: doBot.id, autor: AutorMensagem.BOT }
			expect(await repo.peloMid(conversaId, 'mid.resposta')).toEqual(achada)
			expect(await repo.peloMid(conversaId, 'mid.eco')).toEqual(achada)
			expect(await repo.peloMid(conversaId, 'mid.equipe')).toEqual({
				id: daEquipe.id,
				autor: AutorMensagem.EQUIPE,
			})
			expect(await repo.peloMid(conversaId, 'mid.outro')).toBeNull()
			expect(await repo.peloMid(crypto.randomUUID(), 'mid.eco')).toBeNull()
		})

		it('confirma o envio uma vez só', async () => {
			const enviada = mensagem('oi', null, AutorMensagem.BOT)
			await repo.registrar(enviada)
			await repo.confirmarEnvio(enviada.id, 'mid.a')
			await repo.confirmarEnvio(enviada.id, 'mid.b')
			const [lida] = await repo.recentes(conversaId, 1)
			expect(lida?.idExterno).toBe('mid.a')
		})

		it('apaga as que nunca saíram', async () => {
			const [um, dois, tres] = ['um', 'dois', 'três'].map(texto => mensagem(texto, null, AutorMensagem.BOT))
			for (const m of [um, dois, tres]) if (m) await repo.registrar(m)
			await repo.apagar([dois?.id ?? '', tres?.id ?? ''])
			expect((await repo.recentes(conversaId, 10)).map(m => m.texto)).toEqual(['um'])
		})

		it('a hora da última mensagem da pessoa', async () => {
			expect(await repo.ultimaDaPessoa(conversaId)).toBeNull()
			const depois = new Date(T.getTime() + 60_000)
			await repo.registrar(mensagem('a'))
			await repo.registrar(
				Mensagem.criar({ conversaId, autor: AutorMensagem.PESSOA, texto: 'b', em: depois }),
			)
			await repo.registrar(
				Mensagem.criar({
					conversaId,
					autor: AutorMensagem.BOT,
					texto: 'c',
					em: new Date(T.getTime() + 120_000),
				}),
			)
			expect(await repo.ultimaDaPessoa(conversaId)).toEqual(depois)
		})

		it('conta as respostas do bot desde uma hora: cada sequência de mensagens BOT seguidas é uma', async () => {
			const autores = ['PESSOA', 'BOT', 'BOT', 'PESSOA', 'BOT', 'EQUIPE', 'BOT', 'BOT'] as const
			for (const [i, autor] of autores.entries()) {
				await repo.registrar(
					Mensagem.criar({
						conversaId,
						autor: AutorMensagem[autor],
						texto: `m${i}`,
						em: new Date(T.getTime() + i * 60_000),
					}),
				)
			}
			expect(await repo.respostasDoBotDesde(conversaId, T)).toBe(3)
			// a sequência que começou antes da hora não conta
			expect(await repo.respostasDoBotDesde(conversaId, new Date(T.getTime() + 2 * 60_000))).toBe(2)
			expect(await repo.respostasDoBotDesde(crypto.randomUUID(), T)).toBe(0)
		})

		it('aguardando resposta: a conversa cuja última mensagem é da pessoa, desde a hora pedida', async () => {
			const outra = await abrirOutra()
			const terceira = await abrirOutra()
			await repo.registrar(Mensagem.criar({ conversaId, autor: AutorMensagem.BOT, texto: 'oi', em: T }))
			await repo.registrar(Mensagem.criar({ conversaId, autor: AutorMensagem.PESSOA, texto: 'oi', em: T }))
			await repo.registrar(
				Mensagem.criar({ conversaId: outra, autor: AutorMensagem.PESSOA, texto: 'oi', em: T }),
			)
			await repo.registrar(
				Mensagem.criar({ conversaId: outra, autor: AutorMensagem.BOT, texto: 'oi', em: T }),
			)
			await repo.registrar(
				Mensagem.criar({
					conversaId: terceira,
					autor: AutorMensagem.PESSOA,
					texto: 'oi',
					em: new Date(T.getTime() - 60_000),
				}),
			)
			expect(await repo.aguardandoResposta(new Date(T.getTime() - 1))).toEqual([conversaId])
		})

		it('diz se o bot já disse um trecho nesta conversa; a pessoa e a equipe não contam', async () => {
			await repo.registrar(mensagem('veja dw.test/100%_certo', null, AutorMensagem.PESSOA))
			expect(await repo.botJaDisse(conversaId, 'dw.test/100%_certo')).toBe(false)
			await repo.registrar(mensagem('veja dw.test/100%_certo aqui', null, AutorMensagem.BOT))
			expect(await repo.botJaDisse(conversaId, 'dw.test/100%_certo')).toBe(true)
			// `%` e `_` são letras, e não curinga
			expect(await repo.botJaDisse(conversaId, 'dw%')).toBe(false)
			expect(await repo.botJaDisse(conversaId, 'dw_test')).toBe(false)
			expect(await repo.botJaDisse(crypto.randomUUID(), 'dw.test')).toBe(false)
		})

		it('apaga só as de antes da hora, desta conversa, e diz quantas', async () => {
			const depois = new Date(T.getTime() + 1)
			await repo.registrar(mensagem('velha'))
			await repo.registrar(
				Mensagem.criar({ conversaId, autor: AutorMensagem.BOT, texto: 'nova', em: depois }),
			)
			expect(await repo.apagarAntesDe(crypto.randomUUID(), depois)).toBe(0)
			expect(await repo.apagarAntesDe(conversaId, depois)).toBe(1)
			expect((await repo.recentes(conversaId, 10)).map(m => m.texto)).toEqual(['nova'])
		})

		it('as últimas, da mais antiga para a mais nova, mesmo na mesma hora', async () => {
			for (const texto of ['um', 'dois', 'três']) await repo.registrar(mensagem(texto))
			const recentes = await repo.recentes(conversaId, 2)
			expect(recentes.map(m => m.texto)).toEqual(['dois', 'três'])
			expect(recentes[0]?.em).toEqual(T)
		})
	})

describe('MensagemRepository', () => {
	let testBed: TestBed

	beforeAll(async () => {
		testBed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	contrato('Drizzle', async () => {
		await testBed.reset()
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		const conversas = testBed.resolve<ConversaRepository>(ConversaRepository)
		await conversas.save(conversa)
		let contatos = 0
		const abrirOutra = async () => {
			const outra = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: `outro-${++contatos}` })
			await conversas.save(outra)
			return outra.id.value
		}
		return {
			repo: testBed.resolve<MensagemRepository>(MensagemRepository),
			conversaId: conversa.id.value,
			abrirOutra,
		}
	})

	contrato('Mock', async () => ({
		repo: new MockMensagemRepository(),
		conversaId: crypto.randomUUID(),
		abrirOutra: async () => crypto.randomUUID(),
	}))
})
