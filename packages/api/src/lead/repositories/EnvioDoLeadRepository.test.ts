import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { EnvioDoLead, Lead } from '@lead/entities'
import { SituacaoDoEnvio } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { ADMIN_ID, CORRETOR_ID, OUTRO_CORRETOR, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { sql } from 'drizzle-orm'
import { EnvioDoLeadRepository } from './EnvioDoLeadRepository'
import { LeadRepository } from './LeadRepository'

const SAIDA = new Date('2026-09-30T14:00:00.000Z')

describe('EnvioDoLeadRepository', () => {
	let testBed: TestBed
	let envios: EnvioDoLeadRepository
	let leadId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		envios = testBed.resolve(EnvioDoLeadRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		const lead = Lead.capturar({ nome: 'Ana', telefone: '83999998888' })
		await testBed.resolve<LeadRepository>(LeadRepository).capturar(lead)
		leadId = lead.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const enviar = (corretorId = CORRETOR_ID, agora = SAIDA) =>
		EnvioDoLead.enviar({ leadId, corretorId, enviadoPor: ADMIN_ID, agora })

	it('grava e lê o envio com o prazo', async () => {
		const envio = enviar()
		await envios.insert(envio)

		const lido = await envios.findById(envio.id.value)
		expect(lido?.expiraEm).toEqual(envio.expiraEm)
		expect(lido?.corretorId.value).toBe(CORRETOR_ID)
		expect(lido?.enviadoPor.value).toBe(ADMIN_ID)
		expect(lido?.situacao(SAIDA)).toBe(SituacaoDoEnvio.AGUARDANDO)
	})

	it('grava a resposta', async () => {
		const envio = enviar()
		await envios.insert(envio)
		envio.aceitar(new Date(SAIDA.getTime() + 1_000))
		await envios.save(envio)

		expect((await envios.findById(envio.id.value))?.situacao(SAIDA)).toBe(SituacaoDoEnvio.ACEITO)
	})

	it('o último do lead é o mais recente', async () => {
		expect(await envios.ultimoDoLead(leadId)).toBeNull()
		await envios.insert(enviar(CORRETOR_ID, SAIDA))
		const segundo = enviar(OUTRO_CORRETOR, new Date(SAIDA.getTime() + 10 * 60_000))
		await envios.insert(segundo)

		expect((await envios.ultimoDoLead(leadId))?.id.value).toBe(segundo.id.value)
	})

	it('o banco recusa aceite e recusa no mesmo envio', async () => {
		const envio = enviar()
		await envios.insert(envio)

		const erro = await erroDe(
			db.execute(
				sql`update envio_de_lead set aceita_em = now(), recusada_em = now() where id = ${envio.id.value}`,
			),
		)
		expect(JSON.stringify(erro.cause ?? erro.message)).toContain('envio_de_lead_uma_resposta')
	})
})
