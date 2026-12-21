import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { rotasInternas } from '@lead/handlers'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { DistribuicaoRepository } from '@lead/repositories'
import {
	AceitarLead,
	AvisarGerenteSemContato,
	CobrarPrimeiroContato,
	DefinirPausaNaDistribuicao,
	DevolverLeadAGerente,
	EnviarLead,
	EnviarLeadPelaDistribuicao,
	PausarPorFaltaDeResposta,
	RecusarLead,
	RegistrarContato,
	VerDistribuicao,
} from '@lead/usecases'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as ROTINA_REGISTRY } from '@rotina/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import {
	distribuicaoDeLeads,
	distribuicaoDoLead,
	envioDeLead,
	notificacao,
	preferenciaNotificacao,
	usuario,
} from '@shared/db/drizzle/schema'
import { MockEmailProvider } from '@shared/email'
import type { RouteRegistrar } from '@shared/http/App'
import { DespachoDeNotificacoes, definirDespacho } from '@shared/notificacao/despacho'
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
import { RodarDistribuicao } from './RodarDistribuicao'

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
	(await db.select().from(distribuicaoDoLead).where(eq(distribuicaoDoLead.leadId, leadId)))[0]

const pausaDe = async (id: string) =>
	(
		await db
			.select({
				em: usuario.distribuicaoPausadaEm,
				ate: usuario.distribuicaoPausadaAte,
				por: usuario.distribuicaoPausadaPor,
			})
			.from(usuario)
			.where(eq(usuario.id, id))
	)[0]

const avisos = (destinatarioId: string, tipo: string) =>
	db
		.select()
		.from(notificacao)
		.where(and(eq(notificacao.destinatarioId, destinatarioId), sql`${notificacao.tipo} = ${tipo}`))

describe('distribuição automática dos leads (08/12/2026, refeita em 21/12)', () => {
	let testBed: TestBed
	let rodar: RodarDistribuicao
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
		rodar = testBed.resolve(RodarDistribuicao)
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
		definirDespacho(null)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** A trava de lançamento não tem rota: a equipe técnica liga por SQL (21/12). */
	const ligar = async (ligada = true) => {
		await db
			.insert(distribuicaoDeLeads)
			.values({ id: 1, ligada, ligadaEm: ligada ? new Date() : null })
			.onConflictDoUpdate({
				target: distribuicaoDeLeads.id,
				set: { ligada, ligadaEm: ligada ? new Date() : null },
			})
	}
	const pausa = () => testBed.resolve<DefinirPausaNaDistribuicao>(DefinirPausaNaDistribuicao)
	const ver = (u: AuthenticatedUser) => testBed.resolve<VerDistribuicao>(VerDistribuicao).execute({}, como(u))
	/** Só estes recebem: a gerente pausa os outros corretores até amanhã. */
	const soRecebem = async (...ids: string[]) => {
		const fora = [CORRETOR_ID, OUTRO_CORRETOR, terceiro].filter(id => !ids.includes(id))
		if (fora.length > 0) await pausa().execute({ ids: fora, opcao: 'ATE_AMANHA' }, como(gerente))
	}
	const aos = (texto: string) => setSystemTime(em(texto))
	const passar = () => rodar.execute({}, SISTEMA)
	const leadNovo = (dados: Parameters<typeof criarLeadDaCaptura>[0] = {}) =>
		criarLeadDaCaptura({ createdAt: new Date(), ...dados })
	const aceitar = (envioId: string, corretorId: string) =>
		testBed.resolve<AceitarLead>(AceitarLead).execute({ id: envioId }, como(corretor(corretorId)))

	it('nasce desligada: a rotina não matricula nem envia', async () => {
		const lead = await leadNovo()

		expect(await passar()).toMatchObject({ ligada: false, matriculados: 0, enviados: 0 })
		expect(await enviosDo(lead.id)).toHaveLength(0)
		expect((await ver(gerente)).ligada).toBe(false)
	})

	it('a gerente não liga nem desliga: o Hub só tem a leitura e a pausa', () => {
		const rotas: string[] = []
		const gravar = new Proxy(
			{},
			{ get: (_, metodo) => (caminho: string) => rotas.push(`${String(metodo).toUpperCase()} ${caminho}`) },
		)
		rotasInternas(gravar as Parameters<RouteRegistrar>[0])
		expect(rotas.filter(r => r.includes('/distribuicao'))).toEqual([
			'GET /distribuicao',
			'PUT /distribuicao/pausa',
		])
	})

	it('o lead que já estava na fila quando ligou não sai sozinho; o novo sai', async () => {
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

		it('corretor ativo recebe sem ligar nada; quem está pausado e a gerente, não', async () => {
			await soRecebem(OUTRO_CORRETOR)
			const lead = await leadNovo()

			expect(await passar()).toMatchObject({ matriculados: 1, enviados: 1 })

			const [envio] = await enviosDo(lead.id)
			expect(envio?.corretorId).toBe(OUTRO_CORRETOR)
			expect(envio?.enviadoPor).toBeNull()
			expect(envio && envio.expiraEm.getTime() - envio.enviadaEm.getTime()).toBe(5 * MINUTO)
			expect(await avisos(OUTRO_CORRETOR, 'LEAD_ENVIADO')).toHaveLength(1)
			expect(await avisos(CORRETOR_ID, 'LEAD_ENVIADO')).toHaveLength(0)
			expect(await avisos(ADMIN_ID, 'LEAD_ENVIADO')).toHaveLength(0)
		})

		it('o rodízio alterna: o próximo lead vai a quem recebeu há mais tempo', async () => {
			await soRecebem(CORRETOR_ID, OUTRO_CORRETOR)
			const primeiro = await leadNovo()
			await passar()
			await aceitar((await enviosDo(primeiro.id))[0]!.id, (await enviosDo(primeiro.id))[0]!.corretorId)
			aos('2026-12-10T10:01:00')
			const segundo = await leadNovo()
			await passar()

			const [a] = await enviosDo(primeiro.id)
			const [b] = await enviosDo(segundo.id)
			expect(new Set([a?.corretorId, b?.corretorId])).toEqual(new Set([CORRETOR_ID, OUTRO_CORRETOR]))
		})

		it('o lead do cadastro no Hub (cliente sem corretor) também entra', async () => {
			const cliente = await criarCliente({ cpf: '52998224725' })
			const lead = await criarLead({ clienteId: cliente.id, createdAt: new Date() })

			await passar()

			expect((await enviosDo(lead.id))[0]?.corretorId).toBe(terceiro)
		})

		it('o corretor do link recebe primeiro', async () => {
			const lead = await leadNovo({ corretorOrigemId: OUTRO_CORRETOR })

			await passar()

			const [envio] = await enviosDo(lead.id)
			expect(envio?.corretorId).toBe(OUTRO_CORRETOR)
			expect((await eventosDe('enviar_lead_pela_distribuicao'))[0]?.dados).toMatchObject({
				doLink: true,
				tentativa: 1,
			})
		})

		it('cada um tem 5 minutos; recusou ou passou, vai ao próximo; 3 sem aceite e volta à gerente, com aviso', async () => {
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
			const [aviso] = await avisos(ADMIN_ID, 'LEAD_DEVOLVIDO')
			expect(aviso?.titulo).toContain('ninguém aceitou')

			aos('2026-12-10T10:20:00')
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(3)
		})

		it('acabaram os disponíveis antes das 3: volta à gerente', async () => {
			await soRecebem(CORRETOR_ID)
			const lead = await leadNovo()
			await passar()
			aos('2026-12-10T10:06:00')

			expect(await passar()).toMatchObject({ devolvidos: 1 })
			expect(await enviosDo(lead.id)).toHaveLength(1)
		})

		it('ninguém disponível: com 10 minutos o lead vai para a gerente, com aviso', async () => {
			await soRecebem()
			const lead = await leadNovo()
			expect(await passar()).toMatchObject({ esperando: 1, devolvidos: 0 })
			aos('2026-12-10T10:09:00')
			expect(await passar()).toMatchObject({ esperando: 1, devolvidos: 0 })

			aos('2026-12-10T10:10:00')
			expect(await passar()).toMatchObject({ devolvidos: 1 })
			expect(await enviosDo(lead.id)).toHaveLength(0)
			expect((await passagemDo(lead.id))?.desfecho).toBe('DEVOLVIDO')
			const [aviso] = await avisos(ADMIN_ID, 'LEAD_DEVOLVIDO')
			expect(aviso?.titulo).toContain('ninguém disponível')
		})

		it('os 10 minutos vêm das regras', async () => {
			await db.update(distribuicaoDeLeads).set({ semNinguemMinutos: 3 })
			await soRecebem()
			await leadNovo()
			await passar()
			aos('2026-12-10T10:03:00')
			expect(await passar()).toMatchObject({ devolvidos: 1 })
		})

		it('alguém volta antes dos 10 minutos: o lead vai a ele', async () => {
			await soRecebem()
			const lead = await leadNovo()
			await passar()
			aos('2026-12-10T10:04:00')
			await pausa().execute({ ids: [CORRETOR_ID], opcao: 'VOLTAR' }, como(corretor(CORRETOR_ID)))

			await passar()
			expect((await enviosDo(lead.id))[0]?.corretorId).toBe(CORRETOR_ID)
		})

		it('aceito: a distribuição sai do lead e ele vira do corretor', async () => {
			await soRecebem(CORRETOR_ID)
			const lead = await leadNovo()
			await passar()
			const [envio] = await enviosDo(lead.id)
			await aceitar(envio!.id, CORRETOR_ID)

			await passar()

			const passagem = await passagemDo(lead.id)
			expect(passagem?.desfecho).toBe('ACEITO')
			expect(passagem?.envioAceitoId).toBe(envio!.id)
		})

		it('a gerente manda à mão: a distribuição sai do lead', async () => {
			await soRecebem(CORRETOR_ID)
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

		it('o envio da distribuição em andamento barra o envio à mão, como o da gerente', async () => {
			const lead = await leadNovo()
			await passar()

			const erro = await erroDe(
				testBed
					.resolve<EnviarLead>(EnviarLead)
					.execute({ id: lead.id, corretorId: OUTRO_CORRETOR }, como(gerente)),
			)
			expect(erro.code).toBe('ENVIO_EM_ANDAMENTO')
		})

		it('desligada pela equipe técnica: nada sai até ligar de novo', async () => {
			await ligar(false)
			const lead = await leadNovo()

			expect(await passar()).toMatchObject({ ligada: false })
			expect(await enviosDo(lead.id)).toHaveLength(0)
		})
	})

	describe('quem tem envio esperando aceite não recebe outro (21/12)', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
			await soRecebem(CORRETOR_ID, OUTRO_CORRETOR)
		})

		it('três leads e dois livres: um para cada, e o terceiro espera alguém responder', async () => {
			const leads = []
			for (const hora of ['10:00:00', '10:00:10', '10:00:20']) {
				aos(`2026-12-10T${hora}`)
				leads.push(await leadNovo())
			}

			expect(await passar()).toMatchObject({ enviados: 2 })
			const [a] = await enviosDo(leads[0]!.id)
			const [b] = await enviosDo(leads[1]!.id)
			expect(new Set([a?.corretorId, b?.corretorId])).toEqual(new Set([CORRETOR_ID, OUTRO_CORRETOR]))
			expect(await enviosDo(leads[2]!.id)).toHaveLength(0)

			aos('2026-12-10T10:01:00')
			await aceitar(a!.id, a!.corretorId)
			await passar()
			expect((await enviosDo(leads[2]!.id))[0]?.corretorId).toBe(a!.corretorId)
		})

		it('o envio à mão da gerente também ocupa o corretor', async () => {
			const daGerente = await leadNovo()
			await testBed
				.resolve<EnviarLead>(EnviarLead)
				.execute({ id: daGerente.id, corretorId: CORRETOR_ID }, como(gerente))
			const lead = await leadNovo()

			await passar()

			expect((await enviosDo(lead.id))[0]?.corretorId).toBe(OUTRO_CORRETOR)
		})

		it('a fila não conta como "ninguém disponível": o lead espera a vez sem ir para a gerente', async () => {
			await leadNovo({ createdAt: em('2026-12-10T09:58:00') })
			await leadNovo({ createdAt: em('2026-12-10T09:59:00') })
			const terceiroLead = await leadNovo()
			await passar()

			aos('2026-12-10T10:04:30')
			expect(await passar()).toMatchObject({ devolvidos: 0, enviados: 0 })
			expect(await enviosDo(terceiroLead.id)).toHaveLength(0)
			expect((await passagemDo(terceiroLead.id))?.desfecho).toBeNull()
		})
	})

	describe('horário das 8 h às 20 h', () => {
		beforeEach(async () => {
			await ligar()
		})

		it('o lead da noite entra na distribuição, espera, e sai às 8h', async () => {
			await soRecebem(CORRETOR_ID)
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

		it('os leads da noite saem às 8h em fila: um por corretor de cada vez', async () => {
			aos('2026-12-10T21:00:00')
			const leads = []
			for (let i = 0; i < 5; i++) leads.push(await leadNovo())

			aos('2026-12-11T08:00:00')
			expect(await passar()).toMatchObject({ enviados: 3, esperando: 2 })
			const vivos = (await Promise.all(leads.map(l => enviosDo(l.id)))).flat()
			expect(new Set(vivos.map(e => e.corretorId)).size).toBe(3)
		})
	})

	describe('saída automática de quem não responde (21/12)', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
			await soRecebem(CORRETOR_ID)
		})

		/** Dois envios seguidos ao corretor, ambos vencidos sem resposta. */
		const perderDois = async () => {
			await leadNovo()
			await passar()
			aos('2026-12-10T10:05:00')
			await passar()
			aos('2026-12-10T10:06:00')
			await leadNovo()
			await passar()
			aos('2026-12-10T10:11:00')
		}

		it('perdeu 2 seguidos: sai até a abertura de amanhã, com aviso, e não recebe mais hoje', async () => {
			await perderDois()

			expect(await passar()).toMatchObject({ pausados: 1 })
			const p = await pausaDe(CORRETOR_ID)
			expect(p?.por).toBe('AUTOMATICA')
			expect(p?.ate?.getTime()).toBe(em('2026-12-11T08:00:00').getTime())
			const [aviso] = await avisos(CORRETOR_ID, 'DISTRIBUICAO_PAUSADA')
			expect(aviso?.titulo).toBe('Você saiu da distribuição de leads')
			expect((await eventosDe('pausar_por_falta_de_resposta'))[0]?.dados).toMatchObject({ perdidos: 2 })
			expect((await ver(corretor(CORRETOR_ID))).eu?.situacao).toBe('PAUSADO_SOZINHO')

			aos('2026-12-10T10:12:00')
			const lead = await leadNovo()
			expect(await passar()).toMatchObject({ pausados: 0, enviados: 0 })
			expect(await enviosDo(lead.id)).toHaveLength(0)
		})

		it('a recusa é resposta: não conta como perdido', async () => {
			const primeiro = await leadNovo()
			await passar()
			const [envio] = await enviosDo(primeiro.id)
			await testBed.resolve<RecusarLead>(RecusarLead).execute({ id: envio!.id }, como(corretor(CORRETOR_ID)))
			aos('2026-12-10T10:01:00')
			await leadNovo()
			await passar()
			aos('2026-12-10T10:06:00')

			expect(await passar()).toMatchObject({ pausados: 0 })
			expect((await pausaDe(CORRETOR_ID))?.ate).toBeNull()
		})

		it('o número de perdidos vem das regras', async () => {
			await db.update(distribuicaoDeLeads).set({ perdidosParaPausar: 3 })
			await perderDois()
			expect(await passar()).toMatchObject({ pausados: 0 })
		})

		it('volta com um toque, e os perdidos de antes não o tiram de novo', async () => {
			await perderDois()
			await passar()

			await pausa().execute({ ids: [CORRETOR_ID], opcao: 'VOLTAR' }, como(corretor(CORRETOR_ID)))
			expect((await ver(corretor(CORRETOR_ID))).eu?.situacao).toBe('RECEBENDO')
			const lead = await leadNovo()
			expect(await passar()).toMatchObject({ pausados: 0, enviados: 1 })
			expect((await enviosDo(lead.id))[0]?.corretorId).toBe(CORRETOR_ID)
		})

		it('volta sozinho na abertura do dia seguinte', async () => {
			await perderDois()
			await passar()

			aos('2026-12-11T08:00:00')
			expect((await ver(corretor(CORRETOR_ID))).eu).toEqual({ situacao: 'RECEBENDO', pausadaAte: null })
			// a pausa da gerente nos outros também acabou às 8h: ela pausa de novo, para o lead ir a ele
			await soRecebem(CORRETOR_ID)
			const lead = await leadNovo()
			expect(await passar()).toMatchObject({ pausados: 0 })
			expect((await enviosDo(lead.id))[0]?.corretorId).toBe(CORRETOR_ID)
		})
	})

	describe('o envio que vence no meio da passada (review antes da PR)', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
			await soRecebem(CORRETOR_ID)
		})

		/** O relógio da passada: as primeiras leituras (a matrícula e a pausa) um instante antes, as outras depois. */
		class RelogioQueAnda extends Relogio {
			private leituras = 0
			constructor(
				private readonly antes: Date,
				private readonly depois: Date,
				private readonly quantasAntes: number,
			) {
				super()
			}
			agora(): Date {
				this.leituras += 1
				return this.leituras <= this.quantasAntes ? this.antes : this.depois
			}
		}

		it('o segundo perdido vence depois da conferência da pausa: ele não recebe outro lead na mesma passada', async () => {
			await leadNovo()
			await passar()
			aos('2026-12-10T10:05:00')
			await passar()
			aos('2026-12-10T10:06:00')
			await leadNovo()
			await passar()
			aos('2026-12-10T10:10:30')
			const terceiro = await leadNovo()
			expect(await passar()).toMatchObject({ enviados: 0 })

			// a passada das 10h11 começa um instante antes de o segundo envio (até 10h11) vencer
			aos('2026-12-10T10:11:00')
			const passada = new RodarDistribuicao(
				new RelogioQueAnda(new Date(em('2026-12-10T10:11:00').getTime() - 100), new Date(), 2),
				testBed.resolve(DistribuicaoRepository),
				testBed.resolve(EnviarLeadPelaDistribuicao),
				testBed.resolve(DevolverLeadAGerente),
				testBed.resolve(CobrarPrimeiroContato),
				testBed.resolve(AvisarGerenteSemContato),
				testBed.resolve(PausarPorFaltaDeResposta),
			)
			expect(await passada.execute({}, SISTEMA)).toMatchObject({ pausados: 0 })

			expect(await enviosDo(terceiro.id)).toHaveLength(0)
			aos('2026-12-10T10:12:00')
			expect(await passar()).toMatchObject({ pausados: 1, enviados: 0 })
			expect(await enviosDo(terceiro.id)).toHaveLength(0)
		})
	})

	describe('e-mail a cada envio da distribuição', () => {
		let email: MockEmailProvider

		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
			await soRecebem(CORRETOR_ID)
			email = new MockEmailProvider()
			definirDespacho(() => new DespachoDeNotificacoes(email))
		})

		it('o corretor recebe o e-mail junto com o envio', async () => {
			await leadNovo()
			await passar()

			const paraEle = email.enviados.filter(e => e.para === 'corretor@dwimoveisjp.com.br')
			expect(paraEle).toHaveLength(1)
			expect(paraEle[0]?.assunto).toContain('Lead da distribuição automática')
		})

		it('respeita a preferência: com o e-mail do tipo desligado, só o aviso no Hub', async () => {
			await db
				.insert(preferenciaNotificacao)
				.values({ usuarioId: CORRETOR_ID, tiposSemEmail: ['LEAD_ENVIADO'] })
			await leadNovo()
			await passar()

			expect(email.enviados.filter(e => e.para === 'corretor@dwimoveisjp.com.br')).toHaveLength(0)
			expect(await avisos(CORRETOR_ID, 'LEAD_ENVIADO')).toHaveLength(1)
		})

		it('com o resumo diário, o envio sai na hora mesmo assim (o prazo é de minutos)', async () => {
			await db.insert(preferenciaNotificacao).values({ usuarioId: CORRETOR_ID, frequencia: 'RESUMO_DIARIO' })
			await leadNovo()
			await passar()

			expect(email.enviados.filter(e => e.para === 'corretor@dwimoveisjp.com.br')).toHaveLength(1)
		})
	})

	describe('cobrança do primeiro contato (1 h, e a gerente com 3 h, no horário)', () => {
		beforeEach(async () => {
			await ligar()
			await soRecebem(CORRETOR_ID)
		})

		const aceitoAs = async (texto: string) => {
			aos(texto)
			const lead = await leadNovo()
			await passar()
			const [envio] = await enviosDo(lead.id)
			await aceitar(envio!.id, CORRETOR_ID)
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

	describe('corretor desativado ou que pausou com envio em aberto', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
			await soRecebem(CORRETOR_ID, OUTRO_CORRETOR)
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
			const erro = await erroDe(aceitar(primeiro!.id, primeiro!.corretorId))
			expect(erro.code).toBe('ENVIO_NAO_ENCONTRADO')
		})

		it('pausou: o envio aberto vale até o prazo e ele ainda aceita; só não recebe outro', async () => {
			const lead = await leadNovo()
			await passar()
			const [envio] = await enviosDo(lead.id)
			await pausa().execute(
				{ ids: [envio!.corretorId], opcao: 'UMA_HORA' },
				como(corretor(envio!.corretorId)),
			)

			aos('2026-12-10T10:02:00')
			expect(await passar()).toMatchObject({ enviados: 0, esperando: 1 })
			await aceitar(envio!.id, envio!.corretorId)

			const outro = await leadNovo()
			await passar()
			expect((await enviosDo(outro.id))[0]?.corretorId).not.toBe(envio!.corretorId)
		})
	})

	describe('duas passadas ao mesmo tempo', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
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
			expect(await eventosDe('enviar_lead_pela_distribuicao')).toHaveLength(1)
		})

		it('não mandam dois leads ao mesmo corretor: quem outra passada reservou fica de fora', async () => {
			await soRecebem(CORRETOR_ID)
			const lead = await leadNovo()
			const distribuicao = testBed.resolve<DistribuicaoRepository>(DistribuicaoRepository)

			/** Outra passada, com outro lead, escolheu o corretor e ainda não confirmou o envio. */
			let soltar: () => void = () => {}
			let reservou = false
			const outraPassada = db.transaction(async tx => {
				reservou = await distribuicao.reservar(CORRETOR_ID, new Date(), tx)
				await new Promise<void>(resolve => {
					soltar = resolve
				})
			})
			await new Promise(resolve => setTimeout(resolve, 50))
			expect(reservou).toBe(true)

			expect(await passar()).toMatchObject({ enviados: 0, esperando: 1 })
			expect(await enviosDo(lead.id)).toHaveLength(0)

			soltar()
			await outraPassada
			expect(await passar()).toMatchObject({ enviados: 1 })
		})

		it('muitos leads e passadas em paralelo: um envio vivo por lead e por corretor', async () => {
			const leads = await Promise.all(Array.from({ length: 5 }, () => leadNovo()))
			await Promise.all([passar(), passar(), passar()])

			const envios = (await Promise.all(leads.map(l => enviosDo(l.id)))).flat()
			for (const lead of leads) expect(envios.filter(e => e.leadId === lead.id).length).toBeLessThanOrEqual(1)
			expect(envios).toHaveLength(3)
			expect(new Set(envios.map(e => e.corretorId)).size).toBe(3)
		})
	})

	describe('a pausa de cada um', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
		})

		it('o corretor pausa 1 hora: não recebe nesse tempo e volta sozinho', async () => {
			await soRecebem(CORRETOR_ID)
			await pausa().execute({ ids: [CORRETOR_ID], opcao: 'UMA_HORA' }, como(corretor(CORRETOR_ID)))
			expect(await ver(corretor(CORRETOR_ID))).toMatchObject({
				eu: { situacao: 'PAUSADO_POR_ELE', pausadaAte: em('2026-12-10T11:00:00') },
			})
			const lead = await leadNovo()
			await passar()
			expect(await enviosDo(lead.id)).toHaveLength(0)

			aos('2026-12-10T11:00:00')
			await passar()
			expect((await enviosDo(lead.id))[0]?.corretorId).toBe(CORRETOR_ID)
		})

		it('"até amanhã" vai até a próxima abertura', async () => {
			await pausa().execute({ ids: [CORRETOR_ID], opcao: 'ATE_AMANHA' }, como(corretor(CORRETOR_ID)))
			expect((await pausaDe(CORRETOR_ID))?.ate?.getTime()).toBe(em('2026-12-11T08:00:00').getTime())
		})

		it('o corretor só mexe na própria pausa', async () => {
			const erro = await erroDe(
				pausa().execute({ ids: [OUTRO_CORRETOR], opcao: 'UMA_HORA' }, como(corretor(CORRETOR_ID))),
			)
			expect(erro.code).toBe('NAO_AUTORIZADO')
		})

		it('a gerente pausa e volta vários de uma vez, um evento por pessoa', async () => {
			await pausa().execute({ ids: [CORRETOR_ID, OUTRO_CORRETOR], opcao: 'ATE_AMANHA' }, como(gerente))

			const equipe = (await ver(gerente)).equipe
			expect(equipe.find(p => p.id === CORRETOR_ID)?.situacao).toBe('PAUSADO_PELA_GERENTE')
			expect(equipe.find(p => p.id === OUTRO_CORRETOR)?.situacao).toBe('PAUSADO_PELA_GERENTE')
			expect(equipe.find(p => p.id === terceiro)?.situacao).toBe('RECEBENDO')
			expect(await eventosDe('definir_pausa_na_distribuicao')).toHaveLength(2)

			await pausa().execute({ ids: [CORRETOR_ID, OUTRO_CORRETOR], opcao: 'VOLTAR' }, como(gerente))
			expect((await ver(gerente)).equipe.every(p => p.situacao === 'RECEBENDO')).toBe(true)
		})

		it('a pausa vale para corretor ativo: correspondente e gerente ficam de fora', async () => {
			for (const id of [CORRESPONDENTE_ID, ADMIN_ID]) {
				const erro = await erroDe(pausa().execute({ ids: [id], opcao: 'UMA_HORA' }, como(gerente)))
				expect(erro.code).toBe('PESSOA_FORA_DO_RODIZIO')
			}
		})
	})

	describe('o que a gerente vê', () => {
		beforeEach(async () => {
			await ligar()
			aos('2026-12-10T10:00:00')
		})

		it('a equipe com a situação, os leads de hoje e o tempo de aceite; as regras em vigor', async () => {
			await soRecebem(CORRETOR_ID)
			const lead = await leadNovo()
			await passar()
			aos('2026-12-10T10:02:00')
			await aceitar((await enviosDo(lead.id))[0]!.id, CORRETOR_ID)

			const visto = await ver(gerente)
			expect(visto.eu).toBeNull()
			expect(visto.regras).toMatchObject({
				prazoDoAceiteMinutos: 5,
				perdidosParaPausar: 2,
				semNinguemMinutos: 10,
			})
			expect(visto.equipe.map(p => p.nome)).toEqual(['Ana Terceira', 'Corretor de Teste', 'Outro Corretor'])
			expect(visto.equipe.find(p => p.id === CORRETOR_ID)).toMatchObject({
				situacao: 'RECEBENDO',
				leadsHoje: 1,
				tempoDeAceiteSegundos: 120,
				aguardandoAceite: false,
			})
			expect(visto.equipe.find(p => p.id === OUTRO_CORRETOR)).toMatchObject({
				situacao: 'PAUSADO_PELA_GERENTE',
				leadsHoje: 0,
				tempoDeAceiteSegundos: null,
			})

			aos('2026-12-10T21:00:00')
			expect((await ver(gerente)).equipe.find(p => p.id === CORRETOR_ID)?.situacao).toBe('FORA_DO_HORARIO')
		})

		it('o corretor vê só a própria situação', async () => {
			const visto = await ver(corretor(CORRETOR_ID))
			expect(visto.eu).toEqual({ situacao: 'RECEBENDO', pausadaAte: null })
			expect(visto.equipe).toEqual([])
		})
	})
})
