import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { Conversa } from '@atendimento/entities'
import { Canal } from '@atendimento/enums'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import {
	ConversaRepository,
	InstagramMessenger,
	type MockInstagramMessenger,
} from '@atendimento/repositories'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import { TABELAS, TestBed } from '@test/support'
import { AvisoAoResponsavel } from './AvisoAoResponsavel'
import { definirEmailDoAviso } from './emailDoAviso'

const PARA = 'gabriel@dw.test'
const T = new Date('2026-12-04T15:00:00Z')

describe('AvisoAoResponsavel (D-15)', () => {
	let bed: TestBed
	let aviso: AvisoAoResponsavel
	let email: MockEmailProvider
	let messenger: MockInstagramMessenger
	let conversas: ConversaRepository
	const log = spyOn(console, 'error').mockImplementation(() => {})

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		aviso = bed.resolve(AvisoAoResponsavel)
		email = bed.resolve<MockEmailProvider>(EmailProvider)
		messenger = bed.resolve<MockInstagramMessenger>(InstagramMessenger)
		conversas = bed.resolve<ConversaRepository>(ConversaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		definirEmailDoAviso(() => email)
		email.enviados.length = 0
		email.entregues.length = 0
		email.falham.clear()
		messenger.limpar()
		log.mockClear()
		process.env.ATENDIMENTO_AVISO_PARA = PARA
	})

	afterEach(() => {
		delete process.env.ATENDIMENTO_AVISO_PARA
	})

	afterAll(async () => {
		definirEmailDoAviso(null)
		log.mockRestore()
		await bed.destroy()
	})

	const passada = async (qualificacao: { nome?: string; telefone?: string } = {}, leadId?: string) => {
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: `1784-${crypto.randomUUID()}` })
		conversa.qualificar(qualificacao)
		conversa.chamouPessoa(T)
		if (leadId) conversa.leadDaPassagem(leadId)
		return conversa
	}
	const corpo = () => email.entregues.map(e => e.texto).join('\n')
	/** O evento que a rodada grava quando passa a conversa para a equipe (o `responder` com a `passagem`). */
	const passou = (conversaId: string, motivo: string) =>
		db.insert(eventoAuditoria).values({
			id: crypto.randomUUID(),
			acao: 'responder',
			autorTipo: 'SISTEMA',
			entidade: 'conversa',
			entidadeId: conversaId,
			dados: {
				resultado: 'texto_fixo',
				ferramentas: [],
				estado: 'COM_PESSOA',
				partes: 1,
				passagem: { desde: T.toISOString(), motivo },
			},
		})

	it('manda ao endereço configurado, com o motivo, o nome, o @, o Direct e a chave da passagem', async () => {
		const conversa = await passada({ nome: 'Carla', telefone: '83999998888' })

		await aviso.avisar(conversa, 'pediu_pessoa')

		const [enviado] = email.entregues
		expect(enviado?.para).toBe(PARA)
		expect(enviado?.assunto).toBe('A Duda chamou você no Instagram')
		expect(enviado?.idempotencia).toBe(`atendimento/${conversa.id.value}/${T.toISOString()}`)
		expect(corpo()).toContain('A pessoa pediu para falar com alguém')
		expect(corpo()).toContain('Carla')
		expect(corpo()).toContain('Carla Mendes (@carla.m)')
		expect(corpo()).toContain('https://www.instagram.com/direct/inbox/')
	})

	it('cada motivo tem o seu texto', async () => {
		for (const [motivo, trecho] of [
			['fora_do_ar', 'A IA da Duda falhou (fora_do_ar)'],
			['sem_credito', 'A IA da Duda falhou (sem_credito)'],
			['vazia', 'A Duda não conseguiu responder'],
			['teto', 'passou de 40 respostas da Duda em 24 h'],
		] as const) {
			email.enviados.length = 0
			email.entregues.length = 0
			await aviso.avisar(await passada(), motivo)
			expect(corpo()).toContain(trecho)
		}
	})

	it('com lead, o link da fila no Hub; sem lead, diz o que faltou (D-28)', async () => {
		await aviso.avisar(
			await passada({ nome: 'Carla', telefone: '83999998888' }, crypto.randomUUID()),
			'pediu_pessoa',
		)
		expect(corpo()).toContain('O lead está na fila do Gerente')
		expect(corpo()).toContain('/dwhub/leads/lista')

		email.enviados.length = 0
		email.entregues.length = 0
		await aviso.avisar(await passada({ telefone: '83999998888' }), 'pediu_pessoa')
		expect(corpo()).toContain('Sem lead: a pessoa não disse o nome')

		email.enviados.length = 0
		email.entregues.length = 0
		await aviso.avisar(await passada({ nome: 'Carla' }), 'pediu_pessoa')
		expect(corpo()).toContain('Sem lead: a pessoa não deu o WhatsApp')
	})

	it('sem o perfil do Instagram (a pessoa bloqueou a DW), manda sem o @', async () => {
		messenger.perfilDoGraph = null
		await aviso.avisar(await passada({ nome: 'Carla' }), 'pediu_pessoa')
		expect(email.entregues).toHaveLength(1)
		expect(corpo()).not.toContain('@')
	})

	it('a mesma passagem gera o mesmo e-mail: nada de hora do envio no corpo', async () => {
		const conversa = await passada({ nome: 'Carla' })
		const enviar = async () => {
			const capturado = spyOn(email, 'enviar')
			await aviso.avisar(conversa, 'pediu_pessoa')
			const envio = capturado.mock.calls[0]?.[0]
			capturado.mockRestore()
			return envio
		}
		const primeiro = await enviar()
		await new Promise(resolve => setTimeout(resolve, 5))
		expect(await enviar()).toEqual(primeiro)
		expect(email.entregues).toHaveLength(1)
	})

	it('sem o endereço configurado, não manda e não lança', async () => {
		delete process.env.ATENDIMENTO_AVISO_PARA
		expect(await aviso.avisar(await passada(), 'pediu_pessoa')).toBe(false)
		expect(email.entregues).toEqual([])
	})

	it('a falha do provedor vai ao log e não lança', async () => {
		email.falham.add(PARA)
		expect(await aviso.avisar(await passada(), 'pediu_pessoa')).toBe(false)
		expect(log).toHaveBeenCalledTimes(1)
	})

	it('o 409 do Resend (a mesma chave com outro corpo) conta como já enviado', async () => {
		spyOn(email, 'enviar').mockRejectedValueOnce(
			Object.assign(new Error('x'), { code: 'FALHA_NO_ENVIO', details: { status: 409 } }),
		)
		expect(await aviso.avisar(await passada(), 'pediu_pessoa')).toBe(true)
		expect(log).not.toHaveBeenCalled()
	})

	it('o e-mail que não responde não segura a rodada: desiste no prazo (Codex na #417)', async () => {
		class ComPrazoCurto extends AvisoAoResponsavel {
			protected override prazoDoEmail = 50
		}
		const travado = {
			enviar: ({ sinal }: { sinal?: AbortSignal }) =>
				new Promise<void>((_, rejeitar) => sinal?.addEventListener('abort', () => rejeitar(sinal.reason))),
		} as unknown as EmailProvider
		definirEmailDoAviso(() => travado)
		const curto = new ComPrazoCurto(messenger, conversas)
		const inicio = performance.now()

		expect(await curto.avisar(await passada(), 'pediu_pessoa')).toBe(false)

		expect(performance.now() - inicio).toBeLessThan(1000)
	})

	it('sem a chave do Resend, a API sobe: o provedor só nasce quando um e-mail vai sair (Codex na #417)', async () => {
		const filho = bed.container.createChildContainer()
		class ResendSemChave {
			constructor() {
				throw new Error('Defina RESEND_API_KEY e RESEND_FROM_EMAIL para enviar e-mail')
			}
		}
		filho.registerSingleton(EmailProvider as never, ResendSemChave as never)
		definirEmailDoAviso(() => filho.resolve<EmailProvider>(EmailProvider as never))
		delete process.env.ATENDIMENTO_AVISO_PARA

		// a fila da Duda monta o aviso na subida da API: sem a chave do Resend, ela tem de subir
		const resolvido = filho.resolve(AvisoAoResponsavel)
		expect(await resolvido.avisar(await passada(), 'pediu_pessoa')).toBe(false)

		process.env.ATENDIMENTO_AVISO_PARA = PARA
		expect(await resolvido.avisar(await passada(), 'pediu_pessoa')).toBe(false)
		expect(log.mock.calls.some(chamada => String(chamada[0]).includes('não saiu'))).toBe(true)
	})

	describe('reenvio ao subir a API', () => {
		it('reenvia a passagem das últimas 24 h que segue em aberto; a que saiu não sai de novo; a que acabou não sai', async () => {
			const falhou = await passada({ nome: 'Ana' })
			const saiu = await passada({ nome: 'Bia' })
			const acabou = await passada({ nome: 'Cris' })
			for (const conversa of [falhou, saiu, acabou]) await conversas.save(conversa)
			await passou(falhou.id.value, 'fora_do_ar')
			await passou(saiu.id.value, 'pediu_pessoa')
			await passou(acabou.id.value, 'pediu_pessoa')
			await aviso.avisar(saiu, 'pediu_pessoa')
			acabou.pessoaEscreveu(new Date(T.getTime() + 25 * 60 * 60_000))
			await conversas.save(acabou)
			email.enviados.length = 0
			email.entregues.length = 0

			expect(await aviso.reenviarPendentes(new Date(T.getTime() + 60 * 60_000))).toBe(2)

			expect(email.entregues.map(e => e.texto).join('\n')).toContain('Ana')
			expect(email.entregues).toHaveLength(1)
		})

		it('a equipe já respondeu depois da passagem: não reenvia', async () => {
			const atendida = await passada({ nome: 'Ana' })
			atendida.equipeEscreveu(new Date(T.getTime() + 10 * 60_000))
			await conversas.save(atendida)
			await passou(atendida.id.value, 'pediu_pessoa')

			expect(await aviso.reenviarPendentes(new Date(T.getTime() + 60 * 60_000))).toBe(0)
			expect(email.entregues).toEqual([])
		})

		it('a passagem de mais de 24 h não é reenviada', async () => {
			const antiga = await passada({ nome: 'Ana' })
			await conversas.save(antiga)
			await passou(antiga.id.value, 'pediu_pessoa')
			expect(await aviso.reenviarPendentes(new Date(T.getTime() + 25 * 60 * 60_000))).toBe(0)
		})
	})
})
