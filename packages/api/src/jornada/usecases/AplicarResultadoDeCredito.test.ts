import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { ResultadoConsulta } from '@credito/enums'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { lead } from '@shared/db/drizzle/schema'
import { ADMIN_ID, CORRETOR_ID, eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { AplicarResultadoDeCredito } from './AplicarResultadoDeCredito'

const sistema = { sistema: true as const }

describe('AplicarResultadoDeCredito', () => {
	let bed: TestBed
	let usecase: AplicarResultadoDeCredito
	let jornadas: JornadaRepository
	let clienteId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, LEAD_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(AplicarResultadoDeCredito)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR_ID })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		clienteId = cliente.id.value
		await jornadas.save(Jornada.create({ clienteId }))
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('LIBERADO leva a jornada a PODE_CONTINUAR, sem lead', async () => {
		const saida = await usecase.execute({ clienteId, resultado: ResultadoConsulta.LIBERADO }, sistema)

		expect(saida).toMatchObject({ estado: EstadoJornada.PODE_CONTINUAR, aplicado: true, leadId: null })
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		expect(await db.select().from(lead)).toHaveLength(0)
	})

	/**
	 * O lead do Hub (task 18): nasce com a jornada em `CPF_INFORMADO` e o lead em `NOVO`, e a consulta
	 * vem depois do commit. Aprovado, o lead é liberado pelo mesmo caminho da liberação manual
	 * (`Lead.liberar`, com motivo e autor), senão a trava de lead vivo seguraria a negociação de quem
	 * o bureau aprovou. O autor é quem pediu a consulta: a sessão, ou, na rotina, quem declarou a
	 * autorização (`responsavelId`, o autor da consulta).
	 */
	describe('LIBERADO com lead vivo', () => {
		const leadVivo = async () => {
			const aberto = Lead.create({ clienteId })
			await bed.resolve<LeadRepository>(LeadRepository).save(aberto)
			return aberto.id.value
		}
		const lido = () => bed.resolve<LeadRepository>(LeadRepository).findByClienteId(clienteId)

		it('libera o lead em nome de quem pediu a consulta, na mesma escrita', async () => {
			const leadId = await leadVivo()
			const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }

			const saida = await usecase.execute({ clienteId, resultado: ResultadoConsulta.LIBERADO }, corretor)

			expect(saida).toMatchObject({ estado: EstadoJornada.PODE_CONTINUAR, aplicado: true, leadId })
			const liberado = await lido()
			expect(liberado?.estado).toBe(EstadoLead.RECUPERADO)
			expect(liberado?.motivoLiberacao).toBe('Crédito aprovado na consulta')
			expect(liberado?.liberadoPor?.value).toBe(CORRETOR_ID)
		})

		it('na rotina, sem sessão, responde quem declarou a autorização', async () => {
			await leadVivo()

			await usecase.execute(
				{ clienteId, resultado: ResultadoConsulta.LIBERADO, reconsulta: true, responsavelId: ADMIN_ID },
				sistema,
			)

			expect((await lido())?.liberadoPor?.value).toBe(ADMIN_ID)
		})

		it('sem ninguém para responder, a jornada anda e o lead espera a liberação manual', async () => {
			await leadVivo()

			await usecase.execute({ clienteId, resultado: ResultadoConsulta.LIBERADO }, sistema)

			expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
			expect((await lido())?.estado).toBe(EstadoLead.NOVO)
		})
	})

	it('BLOQUEADO leva a BLOQUEADO_CORRETOR e abre o lead, na mesma escrita', async () => {
		const saida = await usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO }, sistema)

		expect(saida.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
		const [aberto] = await db.select().from(lead)
		expect(aberto?.clienteId).toBe(clienteId)
		expect(saida.leadId).toBe(aberto?.id ?? '')
		const [evento] = await eventosDe('aplicar_resultado_de_credito')
		expect(evento?.dados).toEqual({
			resultado: 'BLOQUEADO',
			reconsulta: false,
			aplicado: true,
			leadId: aberto?.id,
		})
	})

	it('FALHOU deixa a jornada em CPF_INFORMADO e audita', async () => {
		const saida = await usecase.execute({ clienteId, resultado: ResultadoConsulta.FALHOU }, sistema)

		expect(saida).toMatchObject({ estado: EstadoJornada.CPF_INFORMADO, aplicado: false, leadId: null })
		expect(await eventosDe('aplicar_resultado_de_credito')).toHaveLength(1)
	})

	it('BLOQUEADO duas vezes não abre segundo lead, e devolve o que existe', async () => {
		const primeira = await usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO }, sistema)
		const segunda = await usecase.execute(
			{ clienteId, resultado: ResultadoConsulta.BLOQUEADO, reconsulta: true },
			sistema,
		)

		expect(segunda).toMatchObject({ aplicado: false, leadId: primeira.leadId })
		expect(await db.select().from(lead)).toHaveLength(1)
	})

	it('resultado atrasado não mexe em jornada que já andou', async () => {
		await usecase.execute({ clienteId, resultado: ResultadoConsulta.LIBERADO }, sistema)
		const atrasado = await usecase.execute(
			{ clienteId, resultado: ResultadoConsulta.BLOQUEADO, reconsulta: true },
			sistema,
		)

		expect(atrasado).toMatchObject({ estado: EstadoJornada.PODE_CONTINUAR, aplicado: false })
		expect(await db.select().from(lead)).toHaveLength(0)
	})

	it('duas aplicações simultâneas de BLOQUEADO abrem um lead só', async () => {
		await Promise.all([
			usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO }, sistema),
			usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO }, sistema),
		])
		expect(await db.select().from(lead)).toHaveLength(1)
	})

	it('cliente sem jornada é JORNADA_NAO_ENCONTRADA', async () => {
		const erro = await usecase
			.execute({ clienteId: crypto.randomUUID(), resultado: ResultadoConsulta.LIBERADO }, sistema)
			.catch(e => e)
		expect(erro.code).toBe('JORNADA_NAO_ENCONTRADA')
	})
})
