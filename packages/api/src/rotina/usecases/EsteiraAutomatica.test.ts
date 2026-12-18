import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import {
	AceitarLead,
	DefinirEsteira,
	DefinirRecebimentoDeLeads,
	EnviarLead,
	RecusarLead,
	RegistrarContato,
	VerEsteira,
} from '@lead/usecases'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as ROTINA_REGISTRY } from '@rotina/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { envioDeLead, esteiraDoLead, notificacao, usuario } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarLead,
	criarLeadDaCaptura,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { and, asc, eq, sql } from 'drizzle-orm'
import { RodarEsteira } from './RodarEsteira'

/** A hora de João Pessoa (-03:00), como a pessoa lê. */
const em = (texto: string) => new Date(`${texto}-03:00`)
const MINUTO = 60 * 1000

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const corretor = (id: string): AuthenticatedUser => ({ id, email: `${id}@dw.com`, papel: Papel.CORRETOR })
const como = (u: AuthenticatedUser): ExecutionContext => ({ usuario: u })
const SISTEMA: ExecutionContext = { sistema: true }

/** Os envios do lead, na ordem de nascimento. */
const enviosDo = (leadId: string) =>
	db.select().from(envioDeLead).where(eq(envioDeLead.leadId, leadId)).orderBy(asc(envioDeLead.ordem))

const passagemDo = async (leadId: string) =>
	(await db.select().from(esteiraDoLead).where(eq(esteiraDoLead.leadId, leadId)))[0]

const avisos = (destinatarioId: string, tipo: string) =>
	db
		.select()
		.from(notificacao)
		.where(and(eq(notificacao.destinatarioId, destinatarioId), sql`${notificacao.tipo} = ${tipo}`))

describe('esteira automática dos leads (08/12/2026)', () => {
	let testBed: TestBed
	let rodar: RodarEsteira
	let terceiro: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				LEAD_REGISTRY,
				ROTINA_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				VISITA_REGISTRY,
			],
			tables: TABELAS,
		})
		rodar = testBed.resolve(RodarEsteira)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		// um terceiro corretor, para as três tentativas; nomes em ordem: Ana (terceiro), Corretor de Teste, Outro Corretor
		terceiro = (await criarCorrespondente({ papel: Papel.CORRETOR, nome: 'Ana Terceira' })).id
		setSystemTime(em('2026-12-10T09:00:00'))
	})

	afterEach(() => {
		setSystemTime()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const ligar = () => testBed.resolve<DefinirEsteira>(DefinirEsteira).execute({ ligada: true }, como(gerente))
	const noRodizio = async (...ids: string[]) => {
		for (const id of ids) {
			await testBed
				.resolve<DefinirRecebimentoDeLeads>(DefinirRecebimentoDeLeads)
				.execute({ id, recebeLeads: true }, como(gerente))
		}
	}
	const aos = (texto: string) => setSystemTime(em(texto))
	const passar = () => rodar.execute({}, SISTEMA)
	const leadNovo = (dados: Parameters<typeof criarLeadDaCaptura>[0] = {}) =>
		criarLeadDaCaptura({ createdAt: new Date(), ...dados })

	it('nasce desligada: a rotina não matricula nem envia', async () => {
		await noRodizio(CORRETOR_ID)
		const lead = await leadNovo()

		expect(await passar()).toMatchObject({ ligada: false, matriculados: 0, enviados: 0 })
		expect(await enviosDo(lead.id)).toHaveLength(0)
		expect((await testBed.resolve<VerEsteira>(VerEsteira).execute({}, como(gerente))).ligada).toBe(false)
	})

	it('o lead que já estava na fila quando ligou não sai sozinho; o novo sai', async () => {
		await noRodizio(CORRETOR_ID)
		const antigo = await leadNovo()
		aos('2026-12-10T09:05:00')
		await ligar()
		aos('2026-12-10T09:06:00')
		const novo = await leadNovo()

		await passar()

		expect(await enviosDo(antigo.id)).toHaveLength(0)
		expect(await enviosDo(novo.id)).toHaveLength(1)
	})

	describe('ligada', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
		})

		it('rodízio só entre os disponíveis: quem não ligou a chave não recebe', async () => {
			await noRodizio(OUTRO_CORRETOR)
			const lead = await leadNovo()

			expect(await passar()).toMatchObject({ matriculados: 1, enviados: 1 })

			const [envio] = await enviosDo(lead.id)
			expect(envio?.corretorId).toBe(OUTRO_CORRETOR)
			expect(envio?.enviadoPor).toBeNull()
			expect(envio && envio.expiraEm.getTime() - envio.enviadaEm.getTime()).toBe(5 * MINUTO)
			expect(await avisos(OUTRO_CORRETOR, 'LEAD_ENVIADO')).toHaveLength(1)
			expect(await avisos(CORRETOR_ID, 'LEAD_ENVIADO')).toHaveLength(0)
		})

		it('o rodízio alterna: o próximo lead vai a quem recebeu há mais tempo', async () => {
			await noRodizio(CORRETOR_ID, OUTRO_CORRETOR)
			const primeiro = await leadNovo()
			await passar()
			aos('2026-12-10T10:01:00')
			const segundo = await leadNovo()
			await passar()

			const [a] = await enviosDo(primeiro.id)
			const [b] = await enviosDo(segundo.id)
			expect(new Set([a?.corretorId, b?.corretorId])).toEqual(new Set([CORRETOR_ID, OUTRO_CORRETOR]))
		})

		it('a gerente entra no rodízio se quiser, e o lead do cadastro no Hub (cliente sem corretor) também entra', async () => {
			await noRodizio(ADMIN_ID)
			const cliente = await criarCliente({ cpf: '52998224725' })
			const lead = await criarLead({ clienteId: cliente.id, createdAt: new Date() })

			await passar()

			expect((await enviosDo(lead.id))[0]?.corretorId).toBe(ADMIN_ID)
		})

		it('o corretor do link recebe primeiro', async () => {
			await noRodizio(terceiro, CORRETOR_ID, OUTRO_CORRETOR)
			const lead = await leadNovo({ corretorOrigemId: OUTRO_CORRETOR })

			await passar()

			const [envio] = await enviosDo(lead.id)
			expect(envio?.corretorId).toBe(OUTRO_CORRETOR)
			expect((await eventosDe('enviar_lead_pela_esteira'))[0]?.dados).toMatchObject({
				doLink: true,
				tentativa: 1,
			})
		})

		it('cada um tem 5 minutos; recusou ou passou, vai ao próximo; 3 sem aceite e volta à gerente, com aviso', async () => {
			await noRodizio(terceiro, CORRETOR_ID, OUTRO_CORRETOR)
			const lead = await leadNovo()

			await passar()
			const [primeiro] = await enviosDo(lead.id)
			aos('2026-12-10T10:02:00')
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(1)

			await testBed
				.resolve<RecusarLead>(RecusarLead)
				.execute({ id: primeiro!.id }, como(corretor(primeiro!.corretorId)))
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(2)

			aos('2026-12-10T10:08:00')
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(3)

			aos('2026-12-10T10:14:00')
			expect(await passar()).toMatchObject({ devolvidos: 1, enviados: 0 })

			const envios = await enviosDo(lead.id)
			expect(new Set(envios.map(e => e.corretorId)).size).toBe(3)
			expect((await passagemDo(lead.id))?.desfecho).toBe('DEVOLVIDO')
			expect(await avisos(ADMIN_ID, 'LEAD_DEVOLVIDO')).toHaveLength(1)

			aos('2026-12-10T10:20:00')
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(3)
		})

		it('acabaram os disponíveis antes das 3: volta à gerente', async () => {
			await noRodizio(CORRETOR_ID)
			const lead = await leadNovo()
			await passar()
			aos('2026-12-10T10:06:00')

			expect(await passar()).toMatchObject({ devolvidos: 1 })
			expect(await enviosDo(lead.id)).toHaveLength(1)
		})

		it('ninguém no rodízio: o lead espera alguém ligar a chave', async () => {
			const lead = await leadNovo()
			expect(await passar()).toMatchObject({ esperando: 1, devolvidos: 0 })

			await noRodizio(CORRETOR_ID)
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(1)
		})

		it('aceito: a esteira sai do lead e ele vira do corretor', async () => {
			await noRodizio(CORRETOR_ID)
			const lead = await leadNovo()
			await passar()
			const [envio] = await enviosDo(lead.id)
			await testBed.resolve<AceitarLead>(AceitarLead).execute({ id: envio!.id }, como(corretor(CORRETOR_ID)))

			await passar()

			const passagem = await passagemDo(lead.id)
			expect(passagem?.desfecho).toBe('ACEITO')
			expect(passagem?.envioAceitoId).toBe(envio!.id)
		})

		it('a gerente manda à mão: a esteira sai do lead', async () => {
			await noRodizio(CORRETOR_ID)
			const lead = await leadNovo()
			await passar()
			aos('2026-12-10T10:06:00')
			await testBed
				.resolve<EnviarLead>(EnviarLead)
				.execute({ id: lead.id, corretorId: OUTRO_CORRETOR }, como(gerente))

			await passar()

			expect((await passagemDo(lead.id))?.desfecho).toBe('MANUAL')
			expect(await enviosDo(lead.id)).toHaveLength(2)
		})

		it('o envio da esteira em andamento barra o envio à mão, como o da gerente', async () => {
			await noRodizio(CORRETOR_ID)
			const lead = await leadNovo()
			await passar()

			const erro = await erroDe(
				testBed
					.resolve<EnviarLead>(EnviarLead)
					.execute({ id: lead.id, corretorId: OUTRO_CORRETOR }, como(gerente)),
			)
			expect(erro.code).toBe('ENVIO_EM_ANDAMENTO')
		})

		it('desligar a esteira para tudo: nada sai até ligar de novo', async () => {
			await noRodizio(CORRETOR_ID)
			await testBed.resolve<DefinirEsteira>(DefinirEsteira).execute({ ligada: false }, como(gerente))
			const lead = await leadNovo()

			expect(await passar()).toMatchObject({ ligada: false })
			expect(await enviosDo(lead.id)).toHaveLength(0)
		})
	})

	describe('horário das 8 h às 20 h', () => {
		beforeEach(async () => {
			await ligar()
		})

		it('o lead da noite entra na esteira, espera, e sai às 8h', async () => {
			await noRodizio(CORRETOR_ID)
			aos('2026-12-10T22:30:00')
			const lead = await leadNovo()

			expect(await passar()).toMatchObject({ matriculados: 1, esperando: 1, enviados: 0 })
			aos('2026-12-11T07:59:00')
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(0)

			aos('2026-12-11T08:00:00')
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(1)
		})
	})

	describe('cobrança do primeiro contato (1 h, e a gerente com 3 h, no horário)', () => {
		beforeEach(async () => {
			await ligar()
			await noRodizio(CORRETOR_ID)
		})

		const aceitoAs = async (texto: string) => {
			aos(texto)
			const lead = await leadNovo()
			await passar()
			const [envio] = await enviosDo(lead.id)
			await testBed.resolve<AceitarLead>(AceitarLead).execute({ id: envio!.id }, como(corretor(CORRETOR_ID)))
			await passar()
			return lead
		}

		it('sem contato, cobra o corretor com 1 h e avisa a gerente com 3 h, uma vez cada', async () => {
			const lead = await aceitoAs('2026-12-10T10:00:00')

			aos('2026-12-10T10:59:00')
			expect(await passar()).toMatchObject({ cobrados: 0 })
			aos('2026-12-10T11:00:00')
			expect(await passar()).toMatchObject({ cobrados: 1 })
			aos('2026-12-10T11:30:00')
			expect(await passar()).toMatchObject({ cobrados: 0, gerenteAvisada: 0 })
			expect(await avisos(CORRETOR_ID, 'LEAD_SEM_CONTATO')).toHaveLength(1)

			aos('2026-12-10T13:00:00')
			expect(await passar()).toMatchObject({ gerenteAvisada: 1 })
			aos('2026-12-10T14:00:00')
			expect(await passar()).toMatchObject({ gerenteAvisada: 0 })
			expect(await avisos(ADMIN_ID, 'LEAD_SEM_CONTATO')).toHaveLength(1)
			expect((await passagemDo(lead.id))?.gerenteAvisadaEm).not.toBeNull()
		})

		it('o lead aceito às 19h50 não é cobrado de noite: a 1 h fecha às 8h50', async () => {
			await aceitoAs('2026-12-10T19:50:00')

			aos('2026-12-10T23:00:00')
			expect(await passar()).toMatchObject({ cobrados: 0 })
			aos('2026-12-11T08:49:00')
			expect(await passar()).toMatchObject({ cobrados: 0 })
			aos('2026-12-11T08:50:00')
			expect(await passar()).toMatchObject({ cobrados: 1 })
			aos('2026-12-11T10:49:00')
			expect(await passar()).toMatchObject({ gerenteAvisada: 0 })
			aos('2026-12-11T10:50:00')
			expect(await passar()).toMatchObject({ gerenteAvisada: 1 })
		})

		it('o contato registrado encerra a cobrança', async () => {
			const lead = await aceitoAs('2026-12-10T10:00:00')
			aos('2026-12-10T10:30:00')
			await testBed
				.resolve<RegistrarContato>(RegistrarContato)
				.execute({ id: lead.id, estado: 'CONTATO_PENDENTE' }, como(corretor(CORRETOR_ID)))
			await passar()

			aos('2026-12-10T14:00:00')
			expect(await passar()).toMatchObject({ cobrados: 0, gerenteAvisada: 0 })
			expect((await passagemDo(lead.id))?.cobrancaEncerradaEm).not.toBeNull()
		})
	})

	describe('corretor desativado ou que se desligou com envio em aberto', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
			await noRodizio(CORRETOR_ID, OUTRO_CORRETOR)
		})

		it('desativado: o envio dele se encerra e o lead vai ao próximo sem esperar o prazo', async () => {
			const lead = await leadNovo()
			await passar()
			const [primeiro] = await enviosDo(lead.id)
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, primeiro!.corretorId))

			aos('2026-12-10T10:01:00')
			expect(await passar()).toMatchObject({ enviados: 1 })

			const [encerrado, segundo] = await enviosDo(lead.id)
			expect(encerrado?.expiraEm.getTime()).toBe(em('2026-12-10T10:01:00').getTime())
			expect(segundo?.corretorId).not.toBe(primeiro!.corretorId)
			const erro = await erroDe(
				testBed
					.resolve<AceitarLead>(AceitarLead)
					.execute({ id: primeiro!.id }, como(corretor(primeiro!.corretorId))),
			)
			expect(erro.code).toBe('ENVIO_NAO_ENCONTRADO')
		})

		it('desligou a chave: o envio aberto vale até o prazo e ele ainda aceita; só não recebe outro', async () => {
			const lead = await leadNovo()
			await passar()
			const [envio] = await enviosDo(lead.id)
			await testBed
				.resolve<DefinirRecebimentoDeLeads>(DefinirRecebimentoDeLeads)
				.execute({ id: envio!.corretorId, recebeLeads: false }, como(corretor(envio!.corretorId)))

			aos('2026-12-10T10:02:00')
			expect(await passar()).toMatchObject({ enviados: 0, esperando: 1 })
			await testBed
				.resolve<AceitarLead>(AceitarLead)
				.execute({ id: envio!.id }, como(corretor(envio!.corretorId)))

			const outro = await leadNovo()
			await passar()
			expect((await enviosDo(outro.id))[0]?.corretorId).not.toBe(envio!.corretorId)
		})
	})

	describe('duas passadas ao mesmo tempo', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
			await noRodizio(CORRETOR_ID, OUTRO_CORRETOR, terceiro)
		})

		it('não mandam o mesmo lead a dois corretores', async () => {
			const lead = await leadNovo()

			/** Uma transação segura o lead; as duas passadas esperam por ela e correm juntas quando ela solta. */
			let soltar: () => void = () => {}
			const segurando = db.transaction(async tx => {
				await tx.execute(sql`select id from lead where id = ${lead.id} for update`)
				await new Promise<void>(resolve => {
					soltar = resolve
				})
			})
			await new Promise(resolve => setTimeout(resolve, 50))
			const passadas = Promise.all([passar(), passar()])
			await new Promise(resolve => setTimeout(resolve, 300))
			soltar()
			await segurando
			const [a, b] = await passadas

			expect(a.enviados + b.enviados).toBe(1)
			expect(await enviosDo(lead.id)).toHaveLength(1)
			expect(await eventosDe('enviar_lead_pela_esteira')).toHaveLength(1)
		})

		it('muitos leads e passadas em paralelo: um envio vivo por lead', async () => {
			const leads = await Promise.all(Array.from({ length: 5 }, () => leadNovo()))
			await Promise.all([passar(), passar(), passar()])

			for (const lead of leads) expect(await enviosDo(lead.id)).toHaveLength(1)
		})
	})

	describe('a chave de cada um', () => {
		it('o corretor liga a própria; a de outro, não', async () => {
			const definir = testBed.resolve<DefinirRecebimentoDeLeads>(DefinirRecebimentoDeLeads)
			await definir.execute({ id: CORRETOR_ID, recebeLeads: true }, como(corretor(CORRETOR_ID)))
			const erro = await erroDe(
				definir.execute({ id: OUTRO_CORRETOR, recebeLeads: true }, como(corretor(CORRETOR_ID))),
			)
			expect(erro.code).toBe('NAO_AUTORIZADO')

			const visto = await testBed.resolve<VerEsteira>(VerEsteira).execute({}, como(corretor(CORRETOR_ID)))
			expect(visto.eu?.recebeLeads).toBe(true)
			expect(visto.equipe).toEqual([])
		})

		it('o correspondente não entra no rodízio', async () => {
			const erro = await erroDe(
				testBed
					.resolve<DefinirRecebimentoDeLeads>(DefinirRecebimentoDeLeads)
					.execute({ id: CORRESPONDENTE_ID, recebeLeads: true }, como(gerente)),
			)
			expect(erro.code).toBe('PESSOA_FORA_DO_RODIZIO')
		})
	})
})
