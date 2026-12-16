import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import { AutorMensagem, Canal, EstadoConversa } from '@atendimento/enums'
import { DUVIDAS_FREQUENTES } from '@atendimento/objects'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import {
	ConversaRepository,
	InstagramMessenger,
	Llm,
	MensagemRepository,
	type MockInstagramMessenger,
	type MockLlm,
} from '@atendimento/repositories'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { OrigemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { conversa, lead, mensagem } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import { eventosDe, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { asc } from 'drizzle-orm'
import { ConversarNoChat } from './ConversarNoChat'
import { TEXTO_SEM_IA_NO_CHAT } from './Responder'

const CONTATO = {
	renda_reais: null,
	carteira_assinada: null,
	fgts: null,
	restricao_no_nome: null,
	nome: 'Carla Mendes',
	telefone: '83 99876-1234',
	interesse: '2 quartos em Mangabeira',
}

describe('ConversarNoChat', () => {
	let bed: TestBed
	let usecase: ConversarNoChat
	let llm: MockLlm
	let messenger: MockInstagramMessenger
	let conversas: ConversaRepository
	let mensagens: MensagemRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY, ESTOQUE_REGISTRY, LEAD_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(ConversarNoChat)
		llm = bed.resolve<MockLlm>(Llm)
		messenger = bed.resolve<MockInstagramMessenger>(InstagramMessenger)
		conversas = bed.resolve(ConversaRepository)
		mensagens = bed.resolve(MensagemRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		llm.limpar()
		messenger.limpar()
		process.env.CHAT_LIGADO = 'true'
	})

	afterEach(() => {
		delete process.env.CHAT_LIGADO
		delete process.env.CHAT_MENSAGENS_POR_DIA
	})

	afterAll(() => bed.destroy())

	const doBanco = () => db.select().from(mensagem).orderBy(asc(mensagem.ordem))

	it('responde na mesma chamada, grava a conversa e não passa pela Meta', async () => {
		llm.roteiro({ texto: 'Oi! Temos sim.\n\nQuer ver as opções?' })
		const saida = await usecase.execute({ canal: Canal.SITE, texto: 'Tem apartamento?' })

		expect(saida.respostas).toEqual(['Oi! Temos sim.', 'Quer ver as opções?'])
		expect(saida.whatsapp).toBe(false)
		expect((await doBanco()).map(m => [m.autor, m.texto])).toEqual([
			['PESSOA', 'Tem apartamento?'],
			['BOT', 'Oi! Temos sim.'],
			['BOT', 'Quer ver as opções?'],
		])
		expect(messenger.enviadas).toEqual([])
	})

	it('a sessão volta à pessoa, e o banco guarda só o hash dela', async () => {
		const { sessao } = await usecase.execute({ canal: Canal.SITE, texto: 'oi' })
		expect(sessao).toMatch(/^[A-Za-z0-9_-]{43}$/)
		const [linha] = await db.select().from(conversa)
		expect(linha?.contato).toBe(createHash('sha256').update(sessao).digest('hex'))
	})

	it('com a sessão, a conversa continua com o histórico do banco', async () => {
		llm.roteiro({ texto: 'Qual bairro?' }, { texto: 'Certo.' })
		const { sessao } = await usecase.execute({ canal: Canal.SITE, texto: 'oi' })
		await usecase.execute({ canal: Canal.SITE, texto: 'Mangabeira', sessao: sessao })

		expect(await db.select().from(conversa)).toHaveLength(1)
		expect(llm.pedidos[1]?.historico).toEqual([
			{ role: 'user', content: 'oi' },
			{ role: 'assistant', content: 'Qual bairro?' },
			{ role: 'user', content: 'Mangabeira' },
		])
	})

	it('funciona com o Instagram desligado, e a chave dele não a liga', async () => {
		expect((await usecase.execute({ canal: Canal.SITE, texto: 'oi' })).respostas).toEqual(['Oi!'])
		delete process.env.CHAT_LIGADO
		process.env.ATENDIMENTO_LIGADO = 'true'
		try {
			const erro = await erroDe(usecase.execute({ canal: Canal.SITE, texto: 'oi' }))
			expect(erro.code).toBe('CHAT_DESLIGADO')
		} finally {
			delete process.env.ATENDIMENTO_LIGADO
		}
		expect(await db.select().from(conversa)).toHaveLength(1)
	})

	it('o "só anúncio" do Direct não cala o chat (D-37)', async () => {
		process.env.ATENDIMENTO_SO_ANUNCIO = 'true'
		try {
			expect((await usecase.execute({ canal: Canal.SITE, texto: 'oi' })).respostas).toEqual(['Oi!'])
		} finally {
			delete process.env.ATENDIMENTO_SO_ANUNCIO
		}
	})

	it('as regras do chat levam as dúvidas publicadas, e não a qualificação nem o Direct', async () => {
		for (const canal of [Canal.SITE, Canal.APP] as const) await usecase.execute({ canal, texto: 'oi' })
		for (const pedido of llm.pedidos) {
			for (const { resposta } of DUVIDAS_FREQUENTES) expect(pedido.sistema.regras).toContain(resposta)
			expect(pedido.sistema.regras).not.toMatch(/Direct|Instagram/)
			expect(pedido.sistema.situacao).not.toContain('renda')
		}
	})

	it('no app, só consulta os imóveis e passa ao WhatsApp', async () => {
		await usecase.execute({ canal: Canal.APP, texto: 'oi' })
		expect(llm.pedidos[0]?.ferramentas.map(f => f.name)).toEqual([
			'listar_imoveis',
			'ver_imovel',
			'chamar_pessoa',
		])
	})

	it('a ferramenta que o canal não oferece é recusada, mesmo que a IA a chame', async () => {
		llm.roteiro(
			{ ferramentas: [{ nome: 'salvar_qualificacao', entrada: CONTATO }] },
			{ ferramentas: [{ nome: 'entregar_lead', entrada: {} }] },
			{ texto: 'Fale com a equipe.' },
		)
		await usecase.execute({ canal: Canal.APP, texto: 'me liga' })
		expect(await db.select().from(lead)).toEqual([])
		const [linha] = await db.select().from(conversa)
		expect(linha?.telefone).toBeNull()
	})

	it('chamar_pessoa mostra o WhatsApp, sem calar a Duda e sem e-mail', async () => {
		process.env.ATENDIMENTO_AVISO_PARA = 'equipe@exemplo.com'
		const email = bed.resolve<MockEmailProvider>(EmailProvider)
		const antes = email.enviados.length
		try {
			llm.roteiro(
				{ ferramentas: [{ nome: 'chamar_pessoa', entrada: { motivo: 'quer o corretor' } }] },
				{ texto: 'Toque no botão para falar com a equipe.' },
				{ texto: 'Claro, pode perguntar.' },
			)
			const primeira = await usecase.execute({ canal: Canal.SITE, texto: 'quero um corretor' })
			expect(primeira.whatsapp).toBe(true)
			expect(primeira.respostas).toEqual(['Toque no botão para falar com a equipe.'])

			const segunda = await usecase.execute({
				canal: Canal.SITE,
				texto: 'mais uma dúvida',
				sessao: primeira.sessao,
			})
			expect(segunda).toMatchObject({ whatsapp: false, respostas: ['Claro, pode perguntar.'] })
			expect(email.enviados.length).toBe(antes)
		} finally {
			delete process.env.ATENDIMENTO_AVISO_PARA
		}
	})

	it('a IA sabe que a resposta inteira vem depois da ferramenta (roteiro de 08/12)', async () => {
		llm.roteiro(
			{
				texto: 'Pode dificultar.',
				ferramentas: [{ nome: 'chamar_pessoa', entrada: { motivo: 'caso dela' } }],
			},
			{ texto: 'Pode dificultar. Toque no botão.' },
		)
		const { respostas } = await usecase.execute({ canal: Canal.SITE, texto: 'nome sujo financia?' })
		expect(respostas).toEqual(['Pode dificultar. Toque no botão.'])
		expect(JSON.stringify(llm.pedidos[1]?.historico.at(-1))).toContain('escreva agora a resposta inteira')
	})

	it('se a fala convida ao botão sem a ferramenta, o botão aparece mesmo assim', async () => {
		llm.roteiro({ texto: 'Toque no botão do WhatsApp aqui embaixo.' })
		expect((await usecase.execute({ canal: Canal.APP, texto: 'e o meu caso?' })).whatsapp).toBe(true)
	})

	it('no site, nome e WhatsApp bastam para o lead, de origem SITE', async () => {
		llm.roteiro(
			{ ferramentas: [{ nome: 'salvar_qualificacao', entrada: CONTATO }] },
			{ ferramentas: [{ nome: 'entregar_lead', entrada: {} }] },
			{ texto: 'Pronto! Um corretor vai chamar você.' },
		)
		const { respostas, whatsapp } = await usecase.execute({
			canal: Canal.SITE,
			texto: 'sou a Carla, me chamem',
		})
		expect(respostas).toEqual(['Pronto! Um corretor vai chamar você.'])
		// quem não quer esperar, ou cujo WhatsApp já tinha lead parado, tem o botão
		expect(whatsapp).toBe(true)
		const [gravado] = await db.select().from(lead)
		expect(gravado).toMatchObject({
			nome: 'Carla Mendes',
			origem: OrigemDoLead.SITE,
			observacao: 'Quer 2 quartos em Mangabeira.',
		})
		const [linha] = await db.select().from(conversa)
		expect(linha).toMatchObject({ estado: EstadoConversa.ENTREGUE, leadId: gravado?.id })
	})

	it('o WhatsApp que já tem lead: nada muda nele, e a conversa não se liga (Vigia na #426)', async () => {
		const [parado] = await db
			.insert(lead)
			.values({
				id: '0b0b0b0b-0000-4000-8000-000000000001',
				nome: 'Outra Pessoa',
				telefone: '83998761234',
				estado: 'SEM_POSSIBILIDADE',
				observacao: 'nota da equipe',
			})
			.returning()
		llm.roteiro(
			{ ferramentas: [{ nome: 'salvar_qualificacao', entrada: CONTATO }] },
			{ ferramentas: [{ nome: 'entregar_lead', entrada: {} }] },
			{ texto: 'Pronto.' },
		)
		await usecase.execute({ canal: Canal.SITE, texto: 'me chamem no 83 99876-1234' })
		const leads = await db.select().from(lead)
		expect(leads).toHaveLength(1)
		expect(leads[0]).toMatchObject({ estado: 'SEM_POSSIBILIDADE', observacao: 'nota da equipe' })
		const [linha] = await db.select().from(conversa)
		expect(linha).toMatchObject({ estado: EstadoConversa.QUALIFICANDO, leadId: null })
		expect(parado?.id).toBeString()
	})

	it('sem o nome, o lead não nasce', async () => {
		llm.roteiro(
			{ ferramentas: [{ nome: 'salvar_qualificacao', entrada: { ...CONTATO, nome: null } }] },
			{ ferramentas: [{ nome: 'entregar_lead', entrada: {} }] },
			{ texto: 'Qual é o seu nome?' },
		)
		await usecase.execute({ canal: Canal.SITE, texto: 'me chamem no 83 99876-1234' })
		expect(await db.select().from(lead)).toEqual([])
	})

	it('a IA fora do ar: texto fixo com o WhatsApp, e a próxima mensagem tenta de novo', async () => {
		llm.roteiro({ falha: 'fora_do_ar' }, { texto: 'Voltei.' })
		const primeira = await usecase.execute({ canal: Canal.SITE, texto: 'oi' })
		expect(primeira).toMatchObject({ respostas: [TEXTO_SEM_IA_NO_CHAT], whatsapp: true })
		const segunda = await usecase.execute({
			canal: Canal.SITE,
			texto: 'oi?',
			sessao: primeira.sessao,
		})
		expect(segunda.respostas).toEqual(['Voltei.'])
	})

	it('o teto do dia soma site e app, não grava nada e não chama a IA', async () => {
		process.env.CHAT_MENSAGENS_POR_DIA = '2'
		await usecase.execute({ canal: Canal.SITE, texto: 'um' })
		await usecase.execute({ canal: Canal.APP, texto: 'dois' })
		const erro = await erroDe(usecase.execute({ canal: Canal.SITE, texto: 'três' }))

		expect(erro.code).toBe('CHAT_NO_LIMITE')
		expect(llm.pedidos).toHaveLength(2)
		expect(await db.select().from(conversa)).toHaveLength(2)
	})

	it('mensagem vazia, longa demais, sessão fora do formato ou outro canal são recusados', async () => {
		const entradas = [
			{ canal: Canal.SITE, texto: '   ' },
			{ canal: Canal.SITE, texto: 'a'.repeat(1001) },
			{ canal: Canal.SITE, texto: 'oi', sessao: 'curta' },
			{ canal: Canal.INSTAGRAM, texto: 'oi' },
		]
		for (const entrada of entradas) await erroDe(usecase.execute(entrada as never))
		expect(await db.select().from(conversa)).toEqual([])
	})

	it('audita o canal e o estado, sem o texto nem a sessão', async () => {
		await usecase.execute({ canal: Canal.SITE, texto: 'segredo da pessoa' })
		const [evento] = await eventosDe('conversar_no_chat')
		expect(evento?.dados).toEqual({ canal: 'SITE', estado: 'QUALIFICANDO' })
	})

	it('ao subir a API, a conversa do chat não é retomada: ninguém espera a resposta', async () => {
		llm.roteiro({
			antes: async () => {
				const pendentes = await mensagens.aguardandoResposta(new Date(0))
				expect(pendentes).toEqual([])
			},
			texto: 'Oi!',
		})
		const { sessao } = await usecase.execute({ canal: Canal.SITE, texto: 'oi' })
		const contato = createHash('sha256').update(sessao).digest('hex')
		const aberta = await conversas.findByContato(Canal.SITE, contato)
		expect(aberta?.botFala).toBe(true)
		expect((await doBanco()).at(-1)?.autor).toBe(AutorMensagem.BOT)
	})
})
