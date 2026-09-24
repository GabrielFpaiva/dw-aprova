import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarLead,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import type { InjectionToken } from 'tsyringe-neo'
import { FilaDeLeads } from './FilaDeLeads'

/** Hub sem admin: o Dono vê, não opera (decisão 11). */
const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')

describe('hub · A02 leads para recuperar', () => {
	let bed: TestBed
	const ler = (input: object = {}) => bed.resolve<FilaDeLeads>(FilaDeLeads).execute(input, dono)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	const lead = async (estado: string, criado: Date, extra: Record<string, unknown> = {}) => {
		const cliente = await criarCliente({
			nome: `Lead ${estado}`,
			cpf: String(Math.floor(Math.random() * 1e11)).padStart(11, '3'),
			corretorId: CORRETOR_ID,
		})
		return criarLead({ clienteId: cliente.id, estado, createdAt: criado, updatedAt: criado, ...extra })
	}

	it('a fila é todo lead que ainda pode virar cliente, o mais antigo primeiro, com nome, CPF mascarado e corretor', async () => {
		await lead('CONTATO_PENDENTE', diasAtras(2, AGORA))
		await lead('NOVO', diasAtras(5, AGORA))
		await lead('SEM_POSSIBILIDADE', diasAtras(9, AGORA))

		const { leads } = await ler()

		expect(leads.map(l => l.estado)).toEqual(['NOVO', 'CONTATO_PENDENTE'])
		expect(leads[0]).toMatchObject({ nome: 'Lead NOVO', corretor: 'Corretor de Teste', motivo: null })
		expect(leads[0]?.cpf).toMatch(/^•••\.\d{3}\.•••-••$/)
		expect(leads[0]?.desdeEm).toBeInstanceOf(Date)
	})

	it('filtra por estado, mas a contagem por aba é sempre do conjunto inteiro', async () => {
		await lead('NOVO', diasAtras(1, AGORA))
		await lead('NOVO', diasAtras(1, AGORA))
		await lead('EM_AVALIACAO', diasAtras(1, AGORA))

		const tela = await ler({ estado: 'EM_AVALIACAO' })

		expect(tela.leads).toHaveLength(1)
		expect(tela.contagem).toEqual({
			TODOS: 3,
			NOVO: 2,
			CONTATO_PENDENTE: 0,
			CONTATO_REALIZADO: 0,
			EM_AVALIACAO: 1,
			RECUPERADO: 0,
		})
	})

	it('indicadores: na fila e novos da semana; contato pendente e os parados há mais de 2 dias; recuperados no mês', async () => {
		await lead('NOVO', diasAtras(3, AGORA))
		await lead('CONTATO_PENDENTE', diasAtras(1, AGORA))
		await lead('CONTATO_PENDENTE', diasAtras(4, AGORA))
		await lead('RECUPERADO', diasAtras(30, AGORA), {
			motivoLiberacao: 'extrato',
			liberadoPor: ADMIN_ID,
			liberadoEm: diasAtras(5, AGORA),
		})
		await lead('RECUPERADO', diasAtras(60, AGORA), {
			motivoLiberacao: 'extrato',
			liberadoPor: ADMIN_ID,
			liberadoEm: diasAtras(40, AGORA),
		})
		await lead('SEM_POSSIBILIDADE', diasAtras(2, AGORA))

		const { indicadores } = await ler()

		expect(indicadores).toEqual({
			naFila: 5,
			novosNaSemana: 3,
			contatoPendente: 2,
			contatoParado: 1,
			recuperadosNoMes: 1,
			recuperadosSobreContatados: 67,
		})
	})

	it('contato parado segue o prazo da G05: com 5 dias salvos, o lead parado há 4 ainda não conta', async () => {
		await db.insert(regraOperacional).values({ leadSemContatoDias: 5 })
		await lead('CONTATO_PENDENTE', diasAtras(4, AGORA))
		await lead('CONTATO_PENDENTE', diasAtras(6, AGORA))

		const { indicadores } = await ler()

		expect(indicadores.contatoPendente).toBe(2)
		expect(indicadores.contatoParado).toBe(1)
	})
})
