import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INTERVALO_ENTRE_TENTATIVAS_MS, JANELA_DE_REUSO_DIAS, TETO_DE_TENTATIVAS } from '@credito/regras'
import { ConsultaSerasaRepository } from '@credito/repositories'
import { ConsultarCredito } from '@credito/usecases'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { Papel } from '@shared/auth'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { consultaSerasa, jornada, notificacao } from '@shared/db/drizzle/schema'
import {
	BUREAU_MOCK_REGISTRY,
	BUREAU_NAO_CONFIGURADO_REGISTRY,
	CORRETOR_ID,
	relogioControlavel,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { ReconsultarCreditoPendente } from './ReconsultarCreditoPendente'

const CPF = '52998224725'
const sistema = { sistema: true as const }

describe('ReconsultarCreditoPendente', () => {
	let bed: TestBed
	let rotina: ReconsultarCreditoPendente
	let bureau: MockConsultaCreditoProvider
	let relogio: ReturnType<typeof relogioControlavel>
	let jornadas: JornadaRepository
	let clienteId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CREDITO_REGISTRY,
				JORNADA_REGISTRY,
				CLIENTE_REGISTRY,
				LEAD_REGISTRY,
				BUREAU_MOCK_REGISTRY,
			],
			tables: TABELAS,
		})
		relogio = relogioControlavel(bed.container, new Date('2026-09-23T12:00:00Z'))
		rotina = bed.resolve(ReconsultarCreditoPendente)
		bureau = bed.resolve(ConsultaCreditoProvider)
		jornadas = bed.resolve(JornadaRepository)
	})

	/** Um cliente do app, em CPF_INFORMADO, cuja consulta ficou sem resposta. */
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = Cliente.create({ cpf: CPF, corretorId: CORRETOR_ID })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		clienteId = cliente.id.value
		await jornadas.save(Jornada.create({ clienteId }))
		bureau.cenario = 'FALHA'
		await bed.resolve<ConsultarCredito>(ConsultarCredito).execute({ cpf: CPF }, { clienteId })
		bureau.consultados.length = 0
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('antes do intervalo não reconsulta', async () => {
		bureau.cenario = 'LIBERA'
		expect(await rotina.execute({}, sistema)).toEqual({
			resolvidas: 0,
			falhas: 0,
			semJornada: 0,
			semEfeito: 0,
		})
		expect(bureau.consultados).toHaveLength(0)
	})

	it('reconsulta bem-sucedida transiciona a jornada e avisa o corretor', async () => {
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		bureau.cenario = 'LIBERA'

		expect(await rotina.execute({}, sistema)).toEqual({
			resolvidas: 1,
			falhas: 0,
			semJornada: 0,
			semEfeito: 0,
		})
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		const [aviso] = await db.select().from(notificacao)
		expect(aviso).toMatchObject({ destinatarioId: CORRETOR_ID, titulo: 'Consulta de crédito liberada' })
	})

	/**
	 * O lead do Hub (task 18): o corretor declarou a autorização e a consulta ficou sem resposta. Quando
	 * a rotina recebe a aprovação, o lead é liberado em nome de quem declarou (o autor da consulta),
	 * senão ele seguiria na fila e seguraria a negociação.
	 */
	it('aprovação na reconsulta libera o lead do Hub em nome de quem declarou a autorização', async () => {
		const leads = bed.resolve<LeadRepository>(LeadRepository)
		await leads.save(Lead.create({ clienteId }))
		const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
		// uma tentativa com a autorização declarada pelo corretor, que ainda falha
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		await bed.resolve<ConsultarCredito>(ConsultarCredito).execute({ cpf: CPF, consentimento: true }, corretor)
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		bureau.cenario = 'LIBERA'

		expect((await rotina.execute({}, sistema)).resolvidas).toBe(1)

		const liberado = await leads.findByClienteId(clienteId)
		expect(liberado?.estado).toBe(EstadoLead.RECUPERADO)
		expect(liberado?.liberadoPor?.value).toBe(CORRETOR_ID)
	})

	it('falha de novo conta a tentativa, e para no teto', async () => {
		for (let i = 1; i < TETO_DE_TENTATIVAS; i++) {
			relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
			expect((await rotina.execute({}, sistema)).falhas).toBe(1)
		}
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha?.tentativas).toBe(TETO_DE_TENTATIVAS)

		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		expect(await rotina.execute({}, sistema)).toEqual({
			resolvidas: 0,
			falhas: 0,
			semJornada: 0,
			semEfeito: 0,
		})
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('sem jornada: fica fora da fila, sem bureau nem tentativa', async () => {
		await db.delete(jornada).where(eq(jornada.clienteId, clienteId))
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		bureau.cenario = 'LIBERA'

		expect(await rotina.execute({}, sistema)).toEqual({
			resolvidas: 0,
			falhas: 0,
			semJornada: 0,
			semEfeito: 0,
		})
		expect(bureau.consultados).toHaveLength(0)
		expect((await db.select().from(consultaSerasa))[0]?.tentativas).toBe(1)
	})

	it('jornada que já saiu de CPF_INFORMADO: fica fora da fila, sem ir ao bureau', async () => {
		const atual = await jornadas.findByClienteId(clienteId)
		if (!atual) throw new Error('a jornada do beforeEach sumiu')
		atual.serasaLiberou()
		await jornadas.save(atual)
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		bureau.cenario = 'LIBERA'

		expect(await rotina.execute({}, sistema)).toEqual({
			resolvidas: 0,
			falhas: 0,
			semJornada: 0,
			semEfeito: 0,
		})
		expect(bureau.consultados).toHaveLength(0)
	})

	it('só o agendador executa', async () => {
		expect((await rotina.execute({}, { clienteId }).catch(e => e)).code).toBe('NAO_AUTENTICADO')
	})
})

/**
 * Sem a credencial do Serasa a rotina não tenta nada: cada tentativa contra o bureau ausente
 * queimaria o teto de um CPF que o Serasa, quando chegar, ainda pode responder.
 */
describe('ReconsultarCreditoPendente sem bureau configurado', () => {
	let bed: TestBed
	let rotina: ReconsultarCreditoPendente
	let relogio: ReturnType<typeof relogioControlavel>

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CREDITO_REGISTRY,
				JORNADA_REGISTRY,
				CLIENTE_REGISTRY,
				LEAD_REGISTRY,
				BUREAU_NAO_CONFIGURADO_REGISTRY,
			],
			tables: TABELAS,
		})
		relogio = relogioControlavel(bed.container, new Date('2026-09-23T12:00:00Z'))
		rotina = bed.resolve(ReconsultarCreditoPendente)
	})

	/** A `FALHOU` vem direto do repositório: sem bureau, nenhum usecase a gravaria. */
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = Cliente.create({ cpf: CPF, corretorId: CORRETOR_ID })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		await bed
			.resolve<JornadaRepository>(JornadaRepository)
			.save(Jornada.create({ clienteId: cliente.id.value }))
		await bed.resolve<ConsultaSerasaRepository>(ConsultaSerasaRepository).save(
			ConsultaSerasa.registrar({
				cpf: CPF,
				resultado: ResultadoConsulta.FALHOU,
				em: relogio.agora,
				janelaDias: JANELA_DE_REUSO_DIAS,
				erro: 'BUREAU_INDISPONIVEL',
				autorId: null,
				consentimento: null,
			}),
		)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('volta zerada, sem ir ao bureau nem contar tentativa', async () => {
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)

		expect(await rotina.execute({}, sistema)).toEqual({
			resolvidas: 0,
			falhas: 0,
			semJornada: 0,
			semEfeito: 0,
		})
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha).toMatchObject({ resultado: 'FALHOU', tentativas: 1 })
	})
})
