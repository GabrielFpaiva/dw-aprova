import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INTERVALO_ENTRE_TENTATIVAS_MS } from '@credito/regras'
import { ConsultarCredito } from '@credito/usecases'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { consultaSerasa } from '@shared/db/drizzle/schema'
import {
	BUREAU_MOCK_REGISTRY,
	CORRETOR_ID,
	relogioControlavel,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { ReconsultarCreditoPendente } from './ReconsultarCreditoPendente'

const CPF = '52998224725'
const sistema = { sistema: true as const }

/**
 * Task 58 (decisão 2 da supertask de 29/09): o Serasa saiu do fluxo. O job
 * `dw-reconsulta-de-credito` (migration 0030) continua no `pg_cron` até ser tirado à mão, e a rotina
 * responde sem efeito: não vai ao bureau, nem com ele configurado e a consulta vencida esperando.
 */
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

	/** Um cliente em CPF_INFORMADO cuja consulta ficou sem resposta antes da task 58, já vencida. */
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
		bureau.cenario = 'LIBERA'
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('não vai ao bureau e devolve tudo zerado, com a consulta vencida e o bureau configurado', async () => {
		expect(await rotina.execute({}, sistema)).toEqual({
			resolvidas: 0,
			falhas: 0,
			semJornada: 0,
			semEfeito: 0,
		})

		expect(bureau.consultados).toHaveLength(0)
		const [consulta] = await db.select().from(consultaSerasa)
		expect(consulta).toMatchObject({ resultado: 'FALHOU', tentativas: 1 })
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('só o agendador a executa', async () => {
		expect((await rotina.execute({}, {}).catch(e => e)).code).toBe('NAO_AUTENTICADO')
	})
})
