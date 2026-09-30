import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { TETO_DE_TENTATIVAS } from '@credito/regras'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { consultaSerasa, jornada as jornadaTable } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	BUREAU_MOCK_REGISTRY,
	CORRETOR_ID,
	eventosDe,
	OUTRO_CORRETOR,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { LiberarContinuacao } from './LiberarContinuacao'

const CPF_A = '52998224725'
const CPF_B = '15350946056'
const MOTIVO = 'Cliente quitou a dívida e apresentou o comprovante no escritório'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('LiberarContinuacao', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let jornadas: JornadaRepository
	let liberar: LiberarContinuacao
	let leadId: string
	let clienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				BUREAU_MOCK_REGISTRY,
			],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		jornadas = testBed.resolve(JornadaRepository)
		liberar = testBed.resolve(LiberarContinuacao)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()

		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await clientes.save(cliente)
		clienteId = cliente.id.value

		const lead = Lead.create({ clienteId })
		await leads.save(lead)
		leadId = lead.id.value

		const jornada = Jornada.create({ clienteId })
		jornada.serasaBloqueou()
		await jornadas.save(jornada)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('recupera o lead', async () => {
		const { estado } = await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		expect(estado).toBe(EstadoLead.RECUPERADO)
	})

	it('destrava a jornada, que é o ponto da liberação', async () => {
		await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('grava o rastro: motivo, autor e data', async () => {
		await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		const lead = await leads.findByIdNoEscopo(leadId)

		expect(lead?.motivoLiberacao).toBe(MOTIVO)
		expect(lead?.liberadoPor?.value).toBe(CORRETOR_ID)
		expect(lead?.liberadoEm).toBeInstanceOf(Date)
	})

	it('deixa o evento de auditoria com o motivo, além do rastro do próprio lead', async () => {
		await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		const [evento] = await eventosDe('liberar_continuacao')
		expect(evento).toMatchObject({
			entidade: 'lead',
			entidadeId: leadId,
			clienteId,
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			dados: { motivo: MOTIVO, semConsulta: false },
		})
	})

	it('guarda o motivo sem espaço sobrando nas pontas', async () => {
		await liberar.execute({ id: leadId, motivo: `  ${MOTIVO}  ` }, como(Papel.CORRETOR))

		expect((await leads.findByIdNoEscopo(leadId))?.motivoLiberacao).toBe(MOTIVO)
	})

	it('recusa motivo vazio, e nada é liberado', async () => {
		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: leadId, motivo: '   ' }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
	})

	it('recusa liberar duas vezes', async () => {
		await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: leadId, motivo: 'Outro motivo' }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('TRANSICAO_INVALIDA')
		expect((await leads.findByIdNoEscopo(leadId))?.motivoLiberacao).toBe(MOTIVO)
	})

	it('recusa lead que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: '00000000-0000-4000-8000-000000000000', motivo: MOTIVO }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('o corretor não libera lead de carteira alheia, e o erro não revela que ele existe', async () => {
		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR, OUTRO_CORRETOR)),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
		expect((await leads.findByIdNoEscopo(leadId))?.liberadoPor).toBeNull()
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
	})

	/**
	 * Liberar sem jornada não tem metade certa: o lead iria para `RECUPERADO`, que é terminal,
	 * e o cliente ficaria travado sem ninguém poder liberá-lo de novo. Falhar desfaz tudo.
	 */
	it('recusa liberar lead cujo cliente não tem jornada, e nada é gravado', async () => {
		const semJornada = Cliente.create({ cpf: CPF_B, corretorId: CORRETOR_ID })
		await clientes.save(semJornada)
		const lead = Lead.create({ clienteId: semJornada.id.value })
		await leads.save(lead)

		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: lead.id.value, motivo: MOTIVO }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('JORNADA_NAO_ENCONTRADA')

		const relido = await leads.findByIdNoEscopo(lead.id.value)
		expect(relido?.estado).toBe(EstadoLead.NOVO)
		expect(relido?.motivoLiberacao).toBeNull()
		expect(relido?.liberadoPor).toBeNull()
		expect(relido?.liberadoEm).toBeNull()
	})

	/** Cliente do cadastro manual (A14) não tem jornada para destravar: recuperar é só o lead. */
	it('libera o lead de quem foi cadastrado no Hub, sem jornada para destravar', async () => {
		const manual = Cliente.create({ cpf: CPF_B, corretorId: CORRETOR_ID, origem: 'HUB' })
		await clientes.save(manual)
		const lead = Lead.create({ clienteId: manual.id.value })
		await leads.save(lead)

		await liberar.execute({ id: lead.id.value, motivo: MOTIVO }, como(Papel.CORRETOR))

		expect((await leads.findByIdNoEscopo(lead.id.value))?.estado).toBe(EstadoLead.RECUPERADO)
		expect(await jornadas.findByClienteId(manual.id.value)).toBeNull()
	})

	/**
	 * Task 58: o Serasa saiu do fluxo. A jornada que ficou em `CPF_INFORMADO` antes disso não espera
	 * mais a reconsulta: o lead se libera, com a consulta esgotada ou não, com o bureau configurado.
	 */
	describe('jornada parada em CPF_INFORMADO', () => {
		/** Cliente do Hub em CPF_INFORMADO, com lead, e a consulta dele FALHOU `tentativas` vezes. */
		async function semResposta(tentativas: number) {
			const cliente = Cliente.create({ cpf: CPF_B, corretorId: CORRETOR_ID, origem: 'HUB' })
			await clientes.save(cliente)
			await jornadas.save(Jornada.create({ clienteId: cliente.id.value }))
			const lead = Lead.create({ clienteId: cliente.id.value })
			await leads.save(lead)
			const em = new Date()
			await db.insert(consultaSerasa).values({
				id: crypto.randomUUID(),
				cpf: CPF_B,
				resultado: 'FALHOU',
				consultadaEm: em,
				validaAte: em,
				autorId: CORRETOR_ID,
				consentimento: true,
				tentativas,
				erro: 'BUREAU_INDISPONIVEL',
			})
			return { clienteId: cliente.id.value, leadId: lead.id.value }
		}

		for (const [caso, tentativas] of [
			['esgotada', TETO_DE_TENTATIVAS],
			['ainda dentro do teto', 1],
		] as const) {
			it(`consulta ${caso}: libera o lead e leva a jornada a PODE_CONTINUAR, sem consulta`, async () => {
				const alvo = await semResposta(tentativas)

				const { estado } = await liberar.execute({ id: alvo.leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

				expect(estado).toBe(EstadoLead.RECUPERADO)
				expect((await jornadas.findByClienteId(alvo.clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
				const [evento] = await eventosDe('liberar_continuacao')
				expect(evento?.dados).toEqual({ motivo: MOTIVO, semConsulta: true })
			})
		}

		/**
		 * Review da #177: o app (`POST /jornada/credito`) passou a gravar a mesma jornada, travando-a. A
		 * liberação lia sem trava e gravava por cima com o que tinha lido. Com a trava, quem chega
		 * segundo vê a jornada já liberada pelo app, e a auditoria diz isso, não "sem consulta".
		 */
		it('o app liberando ao mesmo tempo: a liberação espera e vê a jornada já liberada', async () => {
			const alvo = await semResposta(1)

			let liberacao: Promise<unknown> | undefined
			await db.transaction(async tx => {
				// o app em andamento: a linha da jornada travada, e o estado novo ainda não confirmado
				await tx.select().from(jornadaTable).where(eq(jornadaTable.clienteId, alvo.clienteId)).for('update')
				liberacao = liberar.execute({ id: alvo.leadId, motivo: MOTIVO }, como(Papel.CORRETOR))
				await new Promise(resolve => setTimeout(resolve, 300))
				await tx
					.update(jornadaTable)
					.set({ estado: EstadoJornada.PODE_CONTINUAR })
					.where(eq(jornadaTable.clienteId, alvo.clienteId))
			})
			await liberacao

			const [evento] = await eventosDe('liberar_continuacao')
			expect(evento?.dados).toEqual({ motivo: MOTIVO, semConsulta: false, jornadaJaLiberada: true })
		})

		it('a jornada que o app já liberou: só o lead muda, e a auditoria diz que a jornada já estava', async () => {
			const alvo = await semResposta(1)
			const jornada = await jornadas.findByClienteId(alvo.clienteId)
			jornada!.liberadaSemConsulta()
			await jornadas.save(jornada!)

			const { estado } = await liberar.execute({ id: alvo.leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

			expect(estado).toBe(EstadoLead.RECUPERADO)
			const [evento] = await eventosDe('liberar_continuacao')
			expect(evento?.dados).toMatchObject({ motivo: MOTIVO, jornadaJaLiberada: true })
		})
	})

	it('o correspondente não libera', async () => {
		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRESPONDENTE)),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})
