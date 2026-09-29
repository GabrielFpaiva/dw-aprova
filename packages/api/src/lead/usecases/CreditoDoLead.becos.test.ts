import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ResultadoConsulta } from '@credito/enums'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INTERVALO_ENTRE_TENTATIVAS_MS } from '@credito/regras'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { AplicarResultadoDeCredito, AvaliarCreditoDaJornada } from '@jornada/usecases'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { jornada as jornadaTable, lead as leadTable } from '@shared/db/drizzle/schema'
import {
	BUREAU_MOCK_REGISTRY,
	CORRETOR_ID,
	eventosDe,
	relogioControlavel,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { CadastrarLeadPeloHub } from './CadastrarLeadPeloHub'
import { EncerrarSemPossibilidade } from './EncerrarSemPossibilidade'
import { LiberarContinuacao } from './LiberarContinuacao'
import { RegistrarContato } from './RegistrarContato'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const sistema = { sistema: true as const }
const esperar = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Os becos do crédito do lead do Hub que a revisão da #158 achou (task 18). Cada teste é o percurso
 * que deixava o corretor sem saída: lead vivo que a trava de negociação segura e que não se libera.
 */
describe('crédito do lead do Hub · becos sem saída', () => {
	let bed: TestBed
	let cadastrar: CadastrarLeadPeloHub
	let encerrar: EncerrarSemPossibilidade
	let registrar: RegistrarContato
	let liberar: LiberarContinuacao
	let aplicar: AplicarResultadoDeCredito
	let avaliar: AvaliarCreditoDaJornada
	let leads: LeadRepository
	let jornadas: JornadaRepository
	let bureau: MockConsultaCreditoProvider
	let relogio: ReturnType<typeof relogioControlavel>

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				BUREAU_MOCK_REGISTRY,
			],
			tables: TABELAS,
		})
		relogio = relogioControlavel(bed.container, new Date('2026-09-30T12:00:00Z'))
		cadastrar = bed.resolve(CadastrarLeadPeloHub)
		encerrar = bed.resolve(EncerrarSemPossibilidade)
		registrar = bed.resolve(RegistrarContato)
		liberar = bed.resolve(LiberarContinuacao)
		aplicar = bed.resolve(AplicarResultadoDeCredito)
		avaliar = bed.resolve(AvaliarCreditoDaJornada)
		leads = bed.resolve(LeadRepository)
		jornadas = bed.resolve(JornadaRepository)
		bureau = bed.resolve(ConsultaCreditoProvider)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bureau.cenario = 'FALHA'
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	/** O cadastro com o bureau fora do ar: lead NOVO, jornada em CPF_INFORMADO, consulta pendente. */
	const pendente = () =>
		cadastrar.execute(
			{ nome: 'Marcos Vieira', cpf: '52998224725', telefone: '83998765432', consentimento: true },
			corretor,
		)

	/**
	 * P1-a: encerrado enquanto a consulta esperava, o lead é pulado quando o crédito é aprovado, e a
	 * jornada fica liberada. Reaberto, o "Liberar" dava 409 (`liberadaPeloCorretor` só sai do bloqueio)
	 * e a trava de lead vivo segurava a negociação. A jornada já liberada deixa liberar só o lead.
	 */
	it('aprovado com o lead encerrado: reaberto, ele se libera, e a auditoria diz que a jornada já estava', async () => {
		const { clienteId, leadId } = await pendente()
		await encerrar.execute({ id: leadId }, corretor)
		await aplicar.execute(
			{ clienteId, resultado: ResultadoConsulta.LIBERADO, reconsulta: true, responsavelId: CORRETOR_ID },
			sistema,
		)
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		await registrar.execute({ id: leadId, estado: EstadoLead.CONTATO_PENDENTE }, corretor)

		const { estado } = await liberar.execute({ id: leadId, motivo: 'Crédito já aprovado' }, corretor)

		expect(estado).toBe(EstadoLead.RECUPERADO)
		const [evento] = await eventosDe('liberar_continuacao')
		expect(evento?.dados).toMatchObject({ motivo: 'Crédito já aprovado', jornadaJaLiberada: true })
	})

	/**
	 * P1-b: o cliente do lead entra no app pelo CPF e a consulta do app aprova, sem sessão da equipe. O
	 * responsável pela liberação é o autor da consulta, quem declarou a autorização no cadastro.
	 */
	it('aprovado pelo app: o lead do Hub é liberado em nome de quem declarou a autorização', async () => {
		const { clienteId } = await pendente()
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		bureau.cenario = 'LIBERA'

		const { estado } = await avaliar.execute({}, { clienteId })

		expect(estado).toBe(EstadoJornada.PODE_CONTINUAR)
		const liberado = await leads.findByClienteId(clienteId)
		expect(liberado?.estado).toBe(EstadoLead.RECUPERADO)
		expect(liberado?.liberadoPor?.value).toBe(CORRETOR_ID)
	})

	/**
	 * P2-a: o crédito aprovado lia o lead sem trava, e um "Encerrar" ao mesmo tempo se perdia (a
	 * liberação gravava por cima). Com a trava na ordem jornada → lead, quem chega depois vê o
	 * encerramento e pula o lead.
	 */
	it('aprovação e encerramento ao mesmo tempo: o encerramento não se perde', async () => {
		const { clienteId, leadId } = await pendente()

		let aprovacao: Promise<unknown> | undefined
		await db.transaction(async tx => {
			// o "Encerrar" em andamento: a linha do lead travada, e o estado novo ainda não confirmado
			await tx.select().from(leadTable).where(eq(leadTable.id, leadId)).for('update')
			aprovacao = aplicar.execute({ clienteId, resultado: ResultadoConsulta.LIBERADO }, corretor)
			await esperar(300)
			await tx
				.update(leadTable)
				.set({ estado: EstadoLead.SEM_POSSIBILIDADE, updatedAt: new Date() })
				.where(eq(leadTable.id, leadId))
		})
		await aprovacao

		expect((await leads.findByClienteId(clienteId))?.estado).toBe(EstadoLead.SEM_POSSIBILIDADE)
		const [linha] = await db.select().from(jornadaTable).where(eq(jornadaTable.clienteId, clienteId))
		expect(linha?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})
})
