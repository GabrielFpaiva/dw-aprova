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
import type Anthropic from '@anthropic-ai/sdk'
import { Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal, EstadoConversa, MotivoDaBarra } from '@atendimento/enums'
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
import { EstadoLead, OrigemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { chaveDaDuda, lead, mensagem, notificacao } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import { ADMIN_ID, eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { criarEmpreendimento } from '@test/support/hub'
import { asc } from 'drizzle-orm'
import { definirEmailDoAviso } from '../emailDoAviso'
import { ReceberMensagem } from './ReceberMensagem'
import { Responder, TEXTO_SEM_IA } from './Responder'

const PESSOA = '1784140000000001'
const MINUTO = 60_000
const QUALIFICACAO_VAZIA = {
	renda_reais: null,
	carteira_assinada: null,
	fgts: null,
	restricao_no_nome: null,
	nome: null,
	telefone: null,
	interesse: null,
}

describe('Responder', () => {
	let bed: TestBed
	let usecase: Responder
	let receber: ReceberMensagem
	let conversas: ConversaRepository
	let mensagens: MensagemRepository
	let llm: MockLlm
	let messenger: MockInstagramMessenger

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY, ESTOQUE_REGISTRY, LEAD_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(Responder)
		receber = bed.resolve(ReceberMensagem)
		conversas = bed.resolve(ConversaRepository)
		mensagens = bed.resolve(MensagemRepository)
		llm = bed.resolve<MockLlm>(Llm)
		messenger = bed.resolve<MockInstagramMessenger>(InstagramMessenger)
	})

	beforeEach(async () => {
		await bed.reset()
		llm.limpar()
		messenger.limpar()
		process.env.ATENDIMENTO_LIGADO = 'true'
	})

	afterEach(() => {
		delete process.env.ATENDIMENTO_LIGADO
		delete process.env.ATENDIMENTO_SO_ANUNCIO
	})

	afterAll(async () => {
		await bed.destroy()
	})

	let mids = 0
	const pessoaEscreve = async (texto = 'oi', em = new Date()) =>
		(await receber.execute({ contato: PESSOA, mid: `mid.p${++mids}`, texto, em, eco: false, anuncio: null }))
			.conversaId
	const equipeEscreve = () =>
		receber.execute({
			contato: PESSOA,
			mid: `mid.e${++mids}`,
			texto: 'Oi, aqui é a Ana',
			em: new Date(),
			eco: true,
			anuncio: null,
		})
	const conversa = () => conversas.findByContato(Canal.INSTAGRAM, PESSOA)
	const doBot = async () =>
		(await db.select().from(mensagem).orderBy(asc(mensagem.ordem))).filter(l => l.autor === 'BOT')
	const ultimoEvento = async () => (await eventosDe('responder')).at(-1)?.dados
	/** O `tool_result` que a IA recebeu na volta `n` (a partir de 1). */
	const resultadoNaVolta = (n: number) => {
		const ultimo = llm.pedidos[n - 1]?.historico.at(-1)
		const blocos = (ultimo?.content ?? []) as Anthropic.Beta.BetaToolResultBlockParam[]
		return blocos[0]
	}

	it('responde em partes, grava como BOT com o mid e audita sem conteúdo', async () => {
		const conversaId = await pessoaEscreve()
		llm.roteiro({ texto: 'Oi! Sou a Duda.\n\nQual a renda da sua família?' })

		expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 2 })

		expect(messenger.enviadas.map(e => e.texto)).toEqual(['Oi! Sou a Duda.', 'Qual a renda da sua família?'])
		expect((await doBot()).every(l => l.idExterno?.startsWith('mid.mock.'))).toBe(true)
		expect(await ultimoEvento()).toEqual({
			resultado: 'resposta',
			ferramentas: [],
			estado: 'QUALIFICANDO',
			partes: 2,
		})
		expect(JSON.stringify(await eventosDe('responder'))).not.toContain(PESSOA)
	})

	it('a IA recebe o histórico, as regras, a situação e as sete ferramentas', async () => {
		await pessoaEscreve('oi')
		const conversaId = await pessoaEscreve('quero um apê')
		await usecase.execute({ conversaId })

		const [pedido] = llm.pedidos
		expect(pedido?.historico).toEqual([{ role: 'user', content: 'oi\n\nquero um apê' }])
		expect(pedido?.sistema.regras).toContain('Você é a Duda')
		expect(pedido?.sistema.situacao).toContain('Ainda falta')
		expect(pedido?.ferramentas).toHaveLength(7)
	})

	it('a fala da equipe entra marcada e a do bot como assistente', async () => {
		const conversaId = await pessoaEscreve('oi')
		await mensagens.registrar(
			Mensagem.criar({ conversaId, autor: AutorMensagem.BOT, texto: 'Oi! Qual sua renda?', em: new Date() }),
		)
		await pessoaEscreve('3 mil')
		await usecase.execute({ conversaId })

		expect(llm.pedidos[0]?.historico).toEqual([
			{ role: 'user', content: 'oi' },
			{ role: 'assistant', content: 'Oi! Qual sua renda?' },
			{ role: 'user', content: '3 mil' },
		])
	})

	it('salvar_qualificacao grava e devolve o que falta; resposta com dado novo não conta tentativa', async () => {
		const conversaId = await pessoaEscreve('ganho 2.800')
		llm.roteiro(
			{
				ferramentas: [{ nome: 'salvar_qualificacao', entrada: { ...QUALIFICACAO_VAZIA, renda_reais: 2800 } }],
			},
			{ texto: 'Anotado! Tem carteira assinada?' },
		)
		await usecase.execute({ conversaId })

		const lida = await conversa()
		expect(lida?.qualificacao.rendaCentavos).toBe(280_000)
		expect(lida?.tentativasSemResposta).toBe(0)
		expect(resultadoNaVolta(2)?.is_error).toBeFalsy()
		expect(String(resultadoNaVolta(2)?.content)).toContain('Ainda falta')
		expect(await ultimoEvento()).toMatchObject({ ferramentas: ['salvar_qualificacao'] })
	})

	it('a volta seguinte leva a resposta inteira da IA de volta, como veio', async () => {
		const conversaId = await pessoaEscreve()
		llm.roteiro(
			{ texto: 'Um instante.', ferramentas: [{ nome: 'listar_imoveis', entrada: {} }] },
			{ texto: 'Pronto.' },
		)
		await usecase.execute({ conversaId })

		const historico = llm.pedidos[1]?.historico ?? []
		const assistente = historico.at(-2)
		expect(assistente?.role).toBe('assistant')
		expect(((assistente?.content ?? []) as { type: string }[]).map(b => b.type)).toEqual(['text', 'tool_use'])
		// só a fala final vai à pessoa: o modelo reescreve depois da ferramenta o que disse antes dela
		expect(messenger.enviadas.map(e => e.texto)).toEqual(['Pronto.'])
	})

	it('a pergunta escrita antes da ferramenta e repetida depois sai uma vez só (roteiro de 04/12)', async () => {
		const conversaId = await pessoaEscreve('quero sair do aluguel')
		const pergunta = 'Qual é a renda familiar bruta por mês?'
		llm.roteiro(
			{ texto: pergunta, ferramentas: [{ nome: 'listar_imoveis', entrada: {} }] },
			{ texto: pergunta },
		)
		await usecase.execute({ conversaId })

		expect(messenger.enviadas.map(e => e.texto)).toEqual([pergunta])
	})

	it('sem fala final, vai o que a IA escreveu antes da ferramenta', async () => {
		const conversaId = await pessoaEscreve('não quero mais')
		llm.roteiro({ texto: 'Tudo bem, até mais!', ferramentas: [{ nome: 'sem_interesse', entrada: {} }] }, {})
		await usecase.execute({ conversaId })

		expect(messenger.enviadas.map(e => e.texto)).toEqual(['Tudo bem, até mais!'])
	})

	/** A primeira resposta da Duda, o oi (D-39). */
	const cumprimenta = async () => {
		const conversaId = await pessoaEscreve('oi')
		llm.roteiro({ texto: 'Oi, tudo bem? Aqui é a Duda, da DW.\n\nComo posso te ajudar?' })
		await usecase.execute({ conversaId })
		return conversaId
	}

	it('o oi da primeira resposta não conta tentativa: nada foi perguntado da qualificação (D-39)', async () => {
		await cumprimenta()
		expect((await conversa())?.tentativasSemResposta).toBe(0)
	})

	it('resposta sem dado novo, com a qualificação incompleta, conta uma tentativa (D-14)', async () => {
		await cumprimenta()
		const conversaId = await pessoaEscreve('hmm')
		llm.roteiro({ texto: 'Qual a renda da sua família?' })
		await usecase.execute({ conversaId })
		expect((await conversa())?.tentativasSemResposta).toBe(1)
	})

	it('depois do oi, barrar por falta de resposta ainda pede duas perguntas (D-14 e D-39)', async () => {
		await cumprimenta()
		const conversaId = await pessoaEscreve('hmm')
		llm.roteiro({ texto: 'Qual a renda da sua família?' })
		await usecase.execute({ conversaId })
		await pessoaEscreve('sei lá')
		llm.roteiro(
			{ ferramentas: [{ nome: 'barrar', entrada: { motivo: 'SEM_RESPOSTA_DA_QUALIFICACAO' } }] },
			{ texto: 'Sem problema, qualquer dúvida é só chamar.' },
		)
		await usecase.execute({ conversaId })
		expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
	})

	it('a pergunta que a Meta recusou não conta tentativa: a pessoa não a recebeu', async () => {
		await cumprimenta()
		const conversaId = await pessoaEscreve('hmm')
		// o oi saiu em duas partes: a pergunta é a terceira chamada
		messenger.falharNa(3, { recusada: true })
		llm.roteiro({ texto: 'Qual a renda da sua família?' })

		expect((await erroDe(usecase.execute({ conversaId }))).code).toBe('FALHA_NO_ENVIO')

		expect((await conversa())?.tentativasSemResposta).toBe(0)
	})

	describe('o eco do bot chega antes do message_id, com o texto mudado (D-25, passo 3)', () => {
		/** Roda quando a parte `n` já saiu e a resposta da Meta ainda não chegou. */
		const ecoNaParte = (
			n: number,
			depois: () => Promise<unknown> = async () => {},
			antes: () => Promise<unknown> = async () => {},
		) =>
			messenger.aoEnviar(async (mid, texto) => {
				if (messenger.enviadas.length !== n) return
				await antes()
				await receber.execute({
					contato: PESSOA,
					mid,
					texto: `${texto} (mudado)`,
					em: new Date(),
					eco: true,
					anuncio: null,
				})
				await depois()
			})

		it('as duas partes saem, e a conversa continua com a Duda', async () => {
			const conversaId = await pessoaEscreve()
			ecoNaParte(1)
			llm.roteiro({ texto: 'Oi!\n\nQual a renda da sua família?' })

			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 2 })

			expect(messenger.enviadas).toHaveLength(2)
			expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect((await conversa())?.comPessoaDesde).toBeNull()
			const linhas = await db.select().from(mensagem).orderBy(asc(mensagem.ordem))
			expect(linhas.map(l => l.autor)).toEqual(['PESSOA', 'BOT', 'BOT'])
			expect(linhas[1]?.ecoMid).toBe(linhas[1]?.idExterno ?? '?')
			expect((await eventosDe('responder')).map(e => e.dados)).toContainEqual(
				expect.objectContaining({ resultado: 'eco_corrigido', estado: 'QUALIFICANDO' }),
			)
		})

		it('a despedida de quem foi passada à equipe: continua com a equipe, desde o chamado', async () => {
			const conversaId = await pessoaEscreve()
			let desde: Date | null = null
			ecoNaParte(
				1,
				async () => {},
				async () => {
					desde = (await conversa())?.comPessoaDesde ?? null
				},
			)
			llm.roteiro(
				{ ferramentas: [{ nome: 'chamar_pessoa', entrada: { motivo: 'pediu' } }] },
				{ texto: 'Chamei a equipe.' },
			)
			await usecase.execute({ conversaId })

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
			expect((await conversa())?.comPessoaDesde).toEqual(desde)
			expect(desde).not.toBeNull()
		})

		it('a equipe entrou de verdade no meio: a conversa fica com ela', async () => {
			const conversaId = await pessoaEscreve()
			ecoNaParte(1, equipeEscreve)
			await usecase.execute({ conversaId })

			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('a pessoa escreveu enquanto a conversa parecia da equipe: pede outra rodada', async () => {
			const conversaId = await pessoaEscreve()
			ecoNaParte(1, () => pessoaEscreve('e o preço?'))

			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 1, responderDeNovo: true })
		})
	})

	it('falha ao gravar o message_id não é falha de envio: as outras partes saem e nada é apagado', async () => {
		const conversaId = await pessoaEscreve()
		const confirmar = spyOn(mensagens, 'confirmarEnvio').mockRejectedValueOnce(new Error('banco fora'))
		const log = spyOn(console, 'error').mockImplementation(() => {})
		try {
			llm.roteiro({ texto: 'Oi!\n\nQual a renda da sua família?' })
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 2 })
			const doMid = log.mock.calls.filter(chamada => String(chamada[0]).includes('message_id não gravado'))
			expect(doMid).toHaveLength(1)
		} finally {
			confirmar.mockRestore()
			log.mockRestore()
		}
		expect(messenger.enviadas).toHaveLength(2)
		expect(await doBot()).toHaveLength(2)
	})

	it('barrar antes da segunda tentativa volta como erro à IA, e a rodada segue', async () => {
		const conversaId = await pessoaEscreve()
		llm.roteiro(
			{ ferramentas: [{ nome: 'barrar', entrada: { motivo: MotivoDaBarra.SEM_RESPOSTA_DA_QUALIFICACAO } }] },
			{ texto: 'Qual a renda da sua família?' },
		)
		await usecase.execute({ conversaId })

		expect(resultadoNaVolta(2)?.is_error).toBe(true)
		expect(String(resultadoNaVolta(2)?.content)).toContain('BARRA_ANTES_DA_SEGUNDA_TENTATIVA')
		expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
		expect(messenger.enviadas).toHaveLength(1)
	})

	it('barrar por curiosidade barra e a despedida sai', async () => {
		const conversaId = await pessoaEscreve('só olhando')
		llm.roteiro(
			{ ferramentas: [{ nome: 'barrar', entrada: { motivo: MotivoDaBarra.SO_OLHANDO } }] },
			{ texto: 'Tudo bem! O site dwimoveisjp.com.br fica aberto.' },
		)
		await usecase.execute({ conversaId })

		expect((await conversa())?.estado).toBe(EstadoConversa.BARRADA)
		expect(messenger.enviadas).toHaveLength(1)
	})

	it('sem_interesse encerra e a despedida sai', async () => {
		const conversaId = await pessoaEscreve('não quero mais')
		llm.roteiro({ texto: 'Tudo bem, até mais!', ferramentas: [{ nome: 'sem_interesse', entrada: {} }] }, {})
		await usecase.execute({ conversaId })

		expect((await conversa())?.estado).toBe(EstadoConversa.ENCERRADA)
		expect(messenger.enviadas.map(e => e.texto)).toEqual(['Tudo bem, até mais!'])
	})

	it('chamar_pessoa passa à equipe, e a despedida sai', async () => {
		const conversaId = await pessoaEscreve('quero falar com alguém')
		llm.roteiro(
			{ ferramentas: [{ nome: 'chamar_pessoa', entrada: { motivo: 'pediu uma pessoa' } }] },
			{ texto: 'Chamei alguém da equipe, que responde por aqui.' },
		)
		await usecase.execute({ conversaId })

		const lida = await conversa()
		expect(lida?.estado).toBe(EstadoConversa.COM_PESSOA)
		expect(messenger.enviadas).toHaveLength(1)
	})

	it('ferramenta desconhecida ou entrada fora do formato volta como erro à IA', async () => {
		const conversaId = await pessoaEscreve()
		llm.roteiro({ ferramentas: [{ nome: 'ver_imovel', entrada: { nada: 1 } }] }, { texto: 'Oi!' })
		await usecase.execute({ conversaId })
		expect(resultadoNaVolta(2)?.is_error).toBe(true)
	})

	describe('imóveis', () => {
		it('listar_imoveis traz só os publicados, com a parcela e sem o valor do prédio', async () => {
			await criarEmpreendimento({
				nome: 'Jardins',
				valor: '250000.00',
				parcelaAPartirDe: '890.00',
				quartos: '2 quartos',
			})
			await criarEmpreendimento({ nome: 'Oculto', publicado: false })
			const conversaId = await pessoaEscreve('quais imóveis?')
			llm.roteiro({ ferramentas: [{ nome: 'listar_imoveis', entrada: {} }] }, { texto: 'Temos o Jardins.' })
			await usecase.execute({ conversaId })

			const conteudo = String(resultadoNaVolta(2)?.content)
			expect(conteudo).toContain('Jardins')
			expect(conteudo).toContain('890.00')
			expect(conteudo).toContain('2 quartos')
			expect(conteudo).not.toContain('250000')
			expect(conteudo).not.toContain('Oculto')
		})

		it('ver_imovel mostra descrição e características; o oculto é erro', async () => {
			const jardins = await criarEmpreendimento({
				nome: 'Jardins',
				descricao: 'Perto do parque',
				valor: '250000.00',
			})
			const oculto = await criarEmpreendimento({ nome: 'Oculto', publicado: false })
			const conversaId = await pessoaEscreve()
			llm.roteiro(
				{
					ferramentas: [
						{ nome: 'ver_imovel', entrada: { id: jardins.id } },
						{ nome: 'ver_imovel', entrada: { id: oculto.id } },
					],
				},
				{ texto: 'É perto do parque.' },
			)
			await usecase.execute({ conversaId })

			const [visto, escondido] = (llm.pedidos[1]?.historico.at(-1)?.content ??
				[]) as Anthropic.Beta.BetaToolResultBlockParam[]
			expect(String(visto?.content)).toContain('Perto do parque')
			expect(String(visto?.content)).not.toContain('250000')
			expect(escondido?.is_error).toBe(true)
		})
	})

	describe('entregar_lead', () => {
		it('incompleta volta como erro à IA', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro({ ferramentas: [{ nome: 'entregar_lead', entrada: {} }] }, { texto: 'Qual seu WhatsApp?' })
			await usecase.execute({ conversaId })
			expect(String(resultadoNaVolta(2)?.content)).toContain('QUALIFICACAO_INCOMPLETA')
			expect((await ultimoEvento())?.ferramentas).not.toContain('entregar_lead')
		})

		it('completa: o lead nasce na fila e a conversa vai a ENTREGUE, na mesma rodada', async () => {
			const conversaId = await pessoaEscreve('Carla, 83 99999-8888')
			llm.roteiro(
				{
					ferramentas: [
						{
							nome: 'salvar_qualificacao',
							entrada: {
								renda_reais: 2800,
								carteira_assinada: true,
								fgts: true,
								restricao_no_nome: false,
								nome: 'Carla',
								telefone: '83999998888',
								interesse: null,
							},
						},
						{ nome: 'entregar_lead', entrada: {} },
					],
				},
				{ texto: 'Pronto! Um corretor vai te chamar no WhatsApp.' },
			)
			await usecase.execute({ conversaId })

			expect(resultadoNaVolta(2)?.is_error).toBeFalsy()
			expect(await ultimoEvento()).toMatchObject({ ferramentas: ['salvar_qualificacao', 'entregar_lead'] })
			expect(JSON.stringify(await eventosDe('responder'))).not.toContain('Carla')
			const [criado] = await db.select().from(lead)
			expect(criado).toMatchObject({
				estado: EstadoLead.NOVO,
				origem: OrigemDoLead.INSTAGRAM,
				telefone: '83999998888',
			})
			const lida = await conversa()
			expect([lida?.estado, lida?.leadId]).toEqual([EstadoConversa.ENTREGUE, criado?.id])
			expect((await eventosDe('entregar_lead'))[0]?.dados).toEqual({ novo: true })
			expect(messenger.enviadas.map(e => e.texto)).toEqual(['Pronto! Um corretor vai te chamar no WhatsApp.'])
		})
	})

	describe('passagem para a equipe com o WhatsApp anotado', () => {
		const anotar = (campos: Record<string, unknown>) => ({
			nome: 'salvar_qualificacao',
			entrada: { ...QUALIFICACAO_VAZIA, ...campos },
		})

		it('chamar_pessoa com nome e WhatsApp: o lead nasce, e a conversa fica com a equipe e com ele', async () => {
			const conversaId = await pessoaEscreve('sou a Carla, 83 99999-8888, quero falar com alguém')
			llm.roteiro(
				{
					ferramentas: [
						anotar({ nome: 'Carla', telefone: '83999998888' }),
						{ nome: 'chamar_pessoa', entrada: { motivo: 'pediu uma pessoa' } },
					],
				},
				{ texto: 'Chamei alguém da equipe.' },
			)
			await usecase.execute({ conversaId })

			const [criado] = await db.select().from(lead)
			const lida = await conversa()
			expect([lida?.estado, lida?.leadId]).toEqual([EstadoConversa.COM_PESSOA, criado?.id])
			expect((await eventosDe('entregar_lead'))[0]?.dados).toEqual({ novo: true, passagem: true })
		})

		it('o texto fixo (a IA caiu) também leva o lead de quem já deu nome e WhatsApp', async () => {
			const conversaId = await pessoaEscreve('Carla, 83 99999-8888')
			llm.roteiro(
				{ ferramentas: [anotar({ nome: 'Carla', telefone: '83999998888' })] },
				{ falha: 'fora_do_ar' },
			)
			await usecase.execute({ conversaId })

			expect(await db.select().from(lead)).toHaveLength(1)
			expect((await conversa())?.leadId).not.toBeNull()
		})

		it('sem o nome não há lead (D-28): a conversa fica com a equipe, sem lead', async () => {
			const conversaId = await pessoaEscreve('83 99999-8888, quero falar com alguém')
			llm.roteiro(
				{
					ferramentas: [
						anotar({ telefone: '83999998888' }),
						{ nome: 'chamar_pessoa', entrada: { motivo: 'pediu uma pessoa' } },
					],
				},
				{ texto: 'Chamei alguém da equipe.' },
			)
			await usecase.execute({ conversaId })

			expect(await db.select().from(lead)).toEqual([])
			const lida = await conversa()
			expect([lida?.estado, lida?.leadId]).toEqual([EstadoConversa.COM_PESSOA, null])
		})

		it('sem o WhatsApp também não', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro(
				{ ferramentas: [anotar({ nome: 'Carla' }), { nome: 'chamar_pessoa', entrada: { motivo: 'pediu' } }] },
				{ texto: 'Chamei alguém da equipe.' },
			)
			await usecase.execute({ conversaId })
			expect(await db.select().from(lead)).toEqual([])
		})
	})

	it('a primeira resposta vai sem aviso de privacidade (decisão do Gabriel, 17/12)', async () => {
		const conversaId = await pessoaEscreve('oi')
		llm.roteiro({ texto: 'Oi! Sou a Duda.' })
		expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 1 })
		expect(messenger.enviadas.map(e => e.texto)).toEqual(['Oi! Sou a Duda.'])
	})

	describe('o e-mail ao Gabriel (D-15)', () => {
		let email: MockEmailProvider
		beforeEach(() => {
			email = bed.resolve<MockEmailProvider>(EmailProvider)
			definirEmailDoAviso(() => email)
			email.enviados.length = 0
			email.falham.clear()
			process.env.ATENDIMENTO_AVISO_PARA = 'gabriel@dw.test'
		})
		afterEach(() => {
			delete process.env.ATENDIMENTO_AVISO_PARA
			definirEmailDoAviso(null)
		})

		it('a passagem manda um e-mail, e o evento da rodada guarda a hora e o motivo, sem dado pessoal', async () => {
			const conversaId = await pessoaEscreve('quero falar com alguém')
			llm.roteiro(
				{ ferramentas: [{ nome: 'chamar_pessoa', entrada: { motivo: 'a Carla pediu uma pessoa' } }] },
				{ texto: 'Chamei alguém da equipe.' },
			)
			await usecase.execute({ conversaId })

			expect(email.enviados).toHaveLength(1)
			expect(email.enviados[0]?.texto).toContain('A pessoa pediu para falar com alguém')
			const desde = (await conversa())?.comPessoaDesde?.toISOString()
			expect(await ultimoEvento()).toMatchObject({ passagem: { desde, motivo: 'pediu_pessoa' } })
			expect(JSON.stringify(await eventosDe('responder'))).not.toContain('Carla')
		})

		it('o texto fixo também avisa, com o motivo da falha', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro({ falha: 'sem_credito' })
			await usecase.execute({ conversaId })
			expect(email.enviados[0]?.texto).toContain('A IA da Duda falhou (sem_credito)')
		})

		it('a resposta que a Meta recusou não segura o e-mail', async () => {
			const conversaId = await pessoaEscreve()
			messenger.falharNa(1, { recusada: true })
			llm.roteiro({ falha: 'fora_do_ar' })
			await erroDe(usecase.execute({ conversaId }))
			expect(email.enviados).toHaveLength(1)
		})

		it('a rodada sem passagem não manda e-mail', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro({ texto: 'Oi!' })
			await usecase.execute({ conversaId })
			expect(email.enviados).toEqual([])
			expect(await ultimoEvento()).not.toHaveProperty('passagem')
		})
	})

	describe('quem espera a equipe (130.5)', () => {
		const pedirUmaPessoa = async (motivo = 'Quis negociar o valor da entrada') => {
			const conversaId = await pessoaEscreve('dá pra baixar a entrada?')
			llm.roteiro(
				{ ferramentas: [{ nome: 'chamar_pessoa', entrada: { motivo } }] },
				{ texto: 'Chamei alguém da equipe.' },
			)
			await usecase.execute({ conversaId })
		}

		it('guarda a hora e a frase da Duda, que não vai à auditoria nem ao aviso', async () => {
			await semearEquipeCompleta()
			await pedirUmaPessoa()
			const lida = await conversa()
			expect(lida?.chamadoMotivo).toBe('Quis negociar o valor da entrada')
			expect(lida?.chamadoEm).toEqual(lida?.comPessoaDesde ?? null)
			const avisos = await db.select().from(notificacao)
			expect(avisos.map(a => a.tipo)).toContain('CONVERSA_PARA_A_EQUIPE')
			expect(avisos.map(a => a.destinatarioId)).toContain(ADMIN_ID)
			expect(JSON.stringify([avisos, await eventosDe('responder')])).not.toContain('negociar')
		})

		it('a rodada sem passagem não avisa as gerentes', async () => {
			await semearEquipeCompleta()
			await usecase.execute({ conversaId: await pessoaEscreve() })
			expect(await db.select().from(notificacao)).toEqual([])
		})

		it('a falha da IA também espera, com um motivo que a gerente entende', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro({ falha: 'sem_credito' })
			await usecase.execute({ conversaId })
			expect((await conversa())?.chamadoMotivo).toBe('A Duda não conseguiu responder')
		})

		it('a equipe responde no Direct, e a pessoa sai da espera', async () => {
			await pedirUmaPessoa()
			await equipeEscreve()
			expect((await conversa())?.chamadoEm).toBeNull()
		})
	})

	describe('o perfil do Instagram (130.5)', () => {
		it('guarda o nome e o @ depois da resposta, uma vez', async () => {
			const conversaId = await pessoaEscreve()
			await usecase.execute({ conversaId })
			expect((await conversa())?.perfilUsername).toBe('carla.m')
			messenger.perfilDoGraph = { nome: 'Outra', username: 'outra' }
			await pessoaEscreve('e aí?')
			await usecase.execute({ conversaId })
			expect((await conversa())?.perfilUsername).toBe('carla.m')
		})

		it('sem perfil da Meta, a rodada segue', async () => {
			messenger.perfilDoGraph = null
			const conversaId = await pessoaEscreve()
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 1 })
			expect((await conversa())?.perfilUsername).toBeNull()
		})
	})

	describe('quando não responde', () => {
		it('a chave da gerente desligada: não chama a IA (130.5)', async () => {
			const conversaId = await pessoaEscreve()
			await db.insert(chaveDaDuda).values({ id: 1, ligada: false })
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 0 })
			expect(llm.pedidos).toEqual([])
		})

		it('a chave desligada enquanto a IA pensa: a resposta não sai (130.5)', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro({ texto: 'Oi!', antes: () => db.insert(chaveDaDuda).values({ id: 1, ligada: false }) })
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 0 })
			expect(messenger.enviadas).toEqual([])
			expect(await ultimoEvento()).toMatchObject({ resultado: 'desistiu' })
		})

		it('chave desligada: não chama a IA', async () => {
			const conversaId = await pessoaEscreve()
			delete process.env.ATENDIMENTO_LIGADO
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 0 })
			expect(llm.pedidos).toEqual([])
			expect(await ultimoEvento()).toMatchObject({ resultado: 'nada' })
		})

		it('só anúncio: a conversa sem anúncio que a retomada agenda não chama a IA (D-37)', async () => {
			const conversaId = await pessoaEscreve()
			process.env.ATENDIMENTO_SO_ANUNCIO = 'true'
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 0 })
			expect(llm.pedidos).toEqual([])
			expect(await ultimoEvento()).toMatchObject({ resultado: 'nada' })
		})

		it('a última mensagem já é do bot', async () => {
			const conversaId = await pessoaEscreve()
			await usecase.execute({ conversaId })
			await usecase.execute({ conversaId })
			expect(llm.pedidos).toHaveLength(1)
		})

		it('a conversa está com a equipe', async () => {
			const conversaId = await pessoaEscreve()
			await equipeEscreve()
			await pessoaEscreve('oi?')
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 0 })
			expect(llm.pedidos).toEqual([])
		})

		it('dentro da transação de outro usecase, recusa antes de chamar a IA (Codex na #412)', async () => {
			const conversaId = await pessoaEscreve()
			const erro = await erroDe(db.transaction(tx => usecase.execute({ conversaId }, { tx })))
			expect(erro.code).toBe('ENVIO_DENTRO_DE_TRANSACAO')
			expect(llm.pedidos).toEqual([])
			expect(messenger.enviadas).toEqual([])
		})

		it('a equipe entra enquanto a IA pensa: nada gravado nem enviado', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro({
				antes: equipeEscreve,
				texto: 'Oi!',
				ferramentas: [],
			})
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 0 })
			expect(messenger.enviadas).toEqual([])
			expect(await doBot()).toEqual([])
			expect(await ultimoEvento()).toMatchObject({ resultado: 'desistiu' })
		})

		it('a pessoa escreve de novo enquanto a IA pensa: desiste, e a próxima rodada responde as duas', async () => {
			const conversaId = await pessoaEscreve('oi')
			llm.roteiro({ antes: () => pessoaEscreve('tem 2 quartos?'), texto: 'Oi!' }, { texto: 'Oi! Tem sim.' })
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 0 })
			expect(await usecase.execute({ conversaId })).toEqual({ enviadas: 1 })
			expect(llm.pedidos[1]?.historico).toEqual([{ role: 'user', content: 'oi\n\ntem 2 quartos?' }])
		})
	})

	describe('texto fixo', () => {
		it('a IA falha: manda o texto fixo e passa à equipe', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro({ falha: 'fora_do_ar' })
			await usecase.execute({ conversaId })

			expect(messenger.enviadas.map(e => e.texto)).toEqual([TEXTO_SEM_IA])
			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
			expect(await ultimoEvento()).toMatchObject({ resultado: 'texto_fixo', motivo: 'fora_do_ar' })
		})

		it('com a IA fora do ar, o texto fixo sai no máximo 1 vez por 24 h na conversa (D-26)', async () => {
			const inicio = Date.now()
			const escreveEm = async (horas: number) => {
				setSystemTime(new Date(inicio + horas * 60 * MINUTO))
				llm.roteiro({ falha: 'fora_do_ar' })
				await usecase.execute({ conversaId: await pessoaEscreve(`${horas} h`) })
				return messenger.enviadas.length
			}
			try {
				expect(await escreveEm(0)).toBe(1)
				expect(await escreveEm(1)).toBe(1)
				expect(await escreveEm(23)).toBe(1)
				expect(await escreveEm(25)).toBe(2)
				expect(await escreveEm(26)).toBe(2)
			} finally {
				setSystemTime()
			}
		})

		it('a IA cai no meio da rodada: o que a pessoa já contou fica', async () => {
			const conversaId = await pessoaEscreve('Carla, 83 99999-8888')
			llm.roteiro(
				{
					ferramentas: [
						{
							nome: 'salvar_qualificacao',
							entrada: { ...QUALIFICACAO_VAZIA, nome: 'Carla', telefone: '83999998888' },
						},
					],
				},
				{ falha: 'fora_do_ar' },
			)
			await usecase.execute({ conversaId })

			const lida = await conversa()
			expect([lida?.estado, lida?.qualificacao.nome, lida?.qualificacao.telefone]).toEqual([
				EstadoConversa.COM_PESSOA,
				'Carla',
				'83999998888',
			])
			expect(await ultimoEvento()).toMatchObject({
				motivo: 'fora_do_ar',
				ferramentas: ['salvar_qualificacao'],
			})
		})

		it('a IA não diz nada: texto fixo', async () => {
			const conversaId = await pessoaEscreve()
			llm.roteiro({})
			await usecase.execute({ conversaId })
			expect(messenger.enviadas.map(e => e.texto)).toEqual([TEXTO_SEM_IA])
			expect(await ultimoEvento()).toMatchObject({ motivo: 'vazia' })
		})

		it('a IA encerra sem dizer nada: em vez do silêncio, a equipe assume, e o que a pessoa contou fica', async () => {
			for (const [nome, entrada] of [
				['sem_interesse', {}],
				['barrar', { motivo: MotivoDaBarra.SO_OLHANDO }],
				['chamar_pessoa', { motivo: 'pediu' }],
			] as const) {
				await bed.reset()
				messenger.limpar()
				const conversaId = await pessoaEscreve()
				llm.roteiro(
					{
						ferramentas: [
							{ nome: 'salvar_qualificacao', entrada: { ...QUALIFICACAO_VAZIA, nome: 'Carla' } },
							{ nome, entrada },
						],
					},
					{},
				)
				await usecase.execute({ conversaId })

				expect(messenger.enviadas.map(e => e.texto)).toEqual([TEXTO_SEM_IA])
				const lida = await conversa()
				expect([lida?.estado, lida?.qualificacao.nome]).toEqual([EstadoConversa.COM_PESSOA, 'Carla'])
			}
		})

		it('depois de quatro voltas de ferramenta, a última é só para responder', async () => {
			const conversaId = await pessoaEscreve()
			const listar = { ferramentas: [{ nome: 'listar_imoveis', entrada: {} }] }
			llm.roteiro(listar, listar, listar, listar, { texto: 'Temos dois.' })
			await usecase.execute({ conversaId })

			expect(llm.pedidos.map(p => p.semFerramenta ?? false)).toEqual([false, false, false, false, true])
			expect(messenger.enviadas.map(e => e.texto)).toEqual(['Temos dois.'])
		})

		it('teto de 40 respostas em 24 h: texto fixo sem chamar a IA', async () => {
			const conversaId = await pessoaEscreve()
			const agora = Date.now()
			for (let i = 0; i < 40; i++) {
				const em = new Date(agora - (40 - i) * MINUTO)
				await mensagens.registrar(
					Mensagem.criar({ conversaId, autor: AutorMensagem.BOT, texto: `r${i}`, em }),
				)
				await mensagens.registrar(
					Mensagem.criar({ conversaId, autor: AutorMensagem.PESSOA, texto: `p${i}`, em }),
				)
			}
			await usecase.execute({ conversaId })

			expect(llm.pedidos).toEqual([])
			expect(messenger.enviadas.map(e => e.texto)).toEqual([TEXTO_SEM_IA])
			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
			expect(await ultimoEvento()).toMatchObject({ resultado: 'texto_fixo', motivo: 'teto' })
		})

		it('a rodada que desiste também conta no teto: ela pagou a IA', async () => {
			const conversaId = await pessoaEscreve()
			for (let i = 0; i < 45; i++) {
				llm.roteiro({ antes: () => pessoaEscreve(`e aí ${i}`), texto: 'Oi!' })
				await usecase.execute({ conversaId })
			}

			expect(llm.pedidos).toHaveLength(40)
			expect(messenger.enviadas.map(e => e.texto)).toEqual([TEXTO_SEM_IA])
			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('a que a Meta recusou também conta no teto', async () => {
			const conversaId = await pessoaEscreve()
			for (let i = 0; i < 45; i++) {
				messenger.limpar()
				messenger.falharNa(1, { recusada: true })
				await usecase.execute({ conversaId }).catch(() => {})
			}

			expect(llm.pedidos).toHaveLength(40)
			expect((await conversa())?.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('o teto é de cada conversa e só olha as últimas 24 h', async () => {
			const conversaId = await pessoaEscreve()
			const recusar = async (vezes: number) => {
				for (let i = 0; i < vezes; i++) {
					messenger.limpar()
					messenger.falharNa(1, { recusada: true })
					await usecase.execute({ conversaId }).catch(() => {})
				}
			}
			try {
				await recusar(39)
				setSystemTime(new Date(Date.now() + 25 * 60 * MINUTO))
				await pessoaEscreve('voltei')
				await recusar(39)
				expect(llm.pedidos).toHaveLength(78)
				expect((await conversa())?.estado).toBe(EstadoConversa.QUALIFICANDO)
			} finally {
				setSystemTime()
			}
		})

		it('39 respostas ainda chamam a IA', async () => {
			const conversaId = await pessoaEscreve()
			const agora = Date.now()
			for (let i = 0; i < 39; i++) {
				const em = new Date(agora - (40 - i) * MINUTO)
				await mensagens.registrar(
					Mensagem.criar({ conversaId, autor: AutorMensagem.BOT, texto: `r${i}`, em }),
				)
				await mensagens.registrar(
					Mensagem.criar({ conversaId, autor: AutorMensagem.PESSOA, texto: `p${i}`, em }),
				)
			}
			await usecase.execute({ conversaId })
			expect(llm.pedidos).toHaveLength(1)
		})
	})
})
