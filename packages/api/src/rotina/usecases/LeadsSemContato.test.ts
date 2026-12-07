import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY as IDENTIDADE_REGISTRY } from '@identidade/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria, lead } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { CopiaStorage, MockCopiaStorage } from '@shared/storage'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ADMIN_ID,
	criarCliente,
	criarLead,
	criarLeadDaCaptura,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { RodarRotinaDiaria } from './RodarRotinaDiaria'

const AGORA = new Date('2027-12-10T11:00:00Z')
const VELHO = new Date('2026-11-01T12:00:00Z')
const RECENTE = new Date('2027-06-01T12:00:00Z')
const sistema = { sistema: true as const }

class RelogioFixo extends Relogio {
	agora(): Date {
		return AGORA
	}
}

const FIXOS: InstanceRegistry = {
	mock: [],
	integration: [
		{ token: Relogio, instance: RelogioFixo },
		{ token: CopiaStorage, instance: MockCopiaStorage },
	],
	real: [],
}

describe('rotina diária · lead sem cliente sem contato há 12 meses (D-35)', () => {
	let bed: TestBed
	let diaria: RodarRotinaDiaria
	const antes = process.env.LIMPEZA_DE_LEADS

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				TITULAR_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				IDENTIDADE_REGISTRY,
				LEAD_REGISTRY,
				INSTANCE_REGISTRY,
				FIXOS,
			],
			tables: TABELAS,
		})
		diaria = bed.resolve(RodarRotinaDiaria)
	})

	/** Dois que sairiam; um com contato da equipe há menos de 12 meses e um com cliente, que ficam. */
	async function semear() {
		const velhos = [
			await criarLeadDaCaptura({ createdAt: VELHO }),
			await criarLeadDaCaptura({ createdAt: VELHO }),
		]
		const comContato = await criarLeadDaCaptura({ createdAt: VELHO })
		await db.insert(eventoAuditoria).values({
			id: randomUUID(),
			acao: 'registrar_contato',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			entidade: 'lead',
			entidadeId: comContato.id,
			dados: {},
			em: RECENTE,
		})
		await criarLead({ clienteId: (await criarCliente({ nome: 'Ana' })).id, createdAt: VELHO })
		return velhos.map(l => l.id)
	}

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterEach(() => {
		if (antes === undefined) delete process.env.LIMPEZA_DE_LEADS
		else process.env.LIMPEZA_DE_LEADS = antes
	})

	afterAll(async () => {
		await bed.destroy()
	})

	it('sem a variável, só conta: o número sai no resultado e nada é apagado', async () => {
		delete process.env.LIMPEZA_DE_LEADS
		await semear()

		const saida = await diaria.execute({}, sistema)

		expect([saida.leadsSemContato, saida.leadsApagados, saida.falhas]).toEqual([2, 0, 0])
		expect(await db.select().from(lead)).toHaveLength(4)
		expect(await eventosDe('apagar_lead_sem_contato')).toEqual([])
	})

	it('com LIMPEZA_DE_LEADS=apagar, apaga os que passaram da guarda e deixa os outros', async () => {
		process.env.LIMPEZA_DE_LEADS = 'apagar'
		const velhos = await semear()

		const saida = await diaria.execute({}, sistema)

		expect([saida.leadsSemContato, saida.leadsApagados, saida.falhas]).toEqual([2, 2, 0])
		const ficaram = (await db.select().from(lead)).map(l => l.id)
		expect(ficaram).toHaveLength(2)
		for (const id of velhos) expect(ficaram).not.toContain(id)
		expect(await eventosDe('apagar_lead_sem_contato')).toHaveLength(2)
	})

	it('qualquer outro valor só conta', async () => {
		process.env.LIMPEZA_DE_LEADS = 'sim'
		await semear()
		expect((await diaria.execute({}, sistema)).leadsApagados).toBe(0)
		expect(await db.select().from(lead)).toHaveLength(4)
	})
})
