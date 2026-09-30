import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { TETO_DE_TENTATIVAS } from '@credito/regras'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { consultaSerasa, jornada } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	BUREAU_MOCK_REGISTRY,
	BUREAU_NAO_CONFIGURADO_REGISTRY,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarLead,
	criarNegociacao,
	criarUnidade,
	diasAtras,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { LeadsDoCorretor } from './LeadsDoCorretor'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('hub · B02 leads do corretor', () => {
	let bed: TestBed
	const ler = (input = {}, ctx = corretor) =>
		bed.resolve<LeadsDoCorretor>(LeadsDoCorretor).execute(input, ctx)

	/** Um cliente da carteira com lead no estado pedido. */
	const lead = async (nome: string, estado: Parameters<typeof criarLead>[0]['estado'], dias = 0) => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome })
		return criarLead({ clienteId: cliente.id, estado, updatedAt: diasAtras(dias) })
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, BUREAU_MOCK_REGISTRY],
			tables: TABELAS,
		})
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(() => bed.destroy())

	it('só o corretor lê', async () => {
		for (const ctx of [
			gerente,
			{ usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
		]) {
			const { error } = await tryCatchAsync(() => ler({}, ctx))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('traz só os leads da carteira dele, com o CPF mascarado', async () => {
		const ana = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Moreira', cpf: '12331812345' })
		await criarLead({ clienteId: ana.id, estado: 'CONTATO_PENDENTE' })
		const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })
		await criarLead({ clienteId: deOutro.id, estado: 'NOVO' })

		const { leads } = await ler()

		expect(leads).toHaveLength(1)
		expect(leads[0]?.cliente).toBe('Ana Paula Moreira')
		expect(leads[0]?.cpf).toBe('•••.318.•••-••')
	})

	it('conta por estado, incluindo o "sem possibilidade" que a aba do corretor mostra', async () => {
		await lead('Novo 1', 'NOVO')
		await lead('Novo 2', 'NOVO')
		await lead('Pendente', 'CONTATO_PENDENTE')
		await lead('Realizado', 'CONTATO_REALIZADO')
		await lead('Avaliação', 'EM_AVALIACAO')
		await lead('Encerrado', 'SEM_POSSIBILIDADE')

		const { contagem } = await ler()

		expect(contagem.TODOS).toBe(6)
		expect(contagem.NOVO).toBe(2)
		expect(contagem.SEM_POSSIBILIDADE).toBe(1)
	})

	it('a aba filtra a lista, mas não a contagem', async () => {
		await lead('Novo', 'NOVO')
		await lead('Pendente', 'CONTATO_PENDENTE')

		const { leads, contagem } = await ler({ estado: 'NOVO' })

		expect(leads.map(l => l.cliente)).toEqual(['Novo'])
		expect(contagem.TODOS).toBe(2)
	})

	it('o lead sem possibilidade não pode ser liberado: só reaberto', async () => {
		await lead('Encerrado', 'SEM_POSSIBILIDADE')
		await lead('Pendente', 'CONTATO_PENDENTE')

		const { leads } = await ler()
		const encerrado = leads.find(l => l.cliente === 'Encerrado')
		const pendente = leads.find(l => l.cliente === 'Pendente')

		expect(encerrado?.podeLiberar).toBe(false)
		expect(encerrado?.proximoContato).toBe('CONTATO_PENDENTE')
		expect(pendente?.podeLiberar).toBe(true)
		expect(pendente?.proximoContato).toBe('CONTATO_REALIZADO')
	})

	/**
	 * Task 18: o lead do Hub com a análise de crédito automática. Reprovado mostra o motivo; sem resposta
	 * mostra a consulta pendente com o "Tentar de novo", e a liberação espera (o `LiberarContinuacao`
	 * recusa antes do teto); esgotado o teto, a liberação manual volta e o "Tentar de novo" some.
	 */
	describe('a análise de crédito na fila', () => {
		const comJornada = async (nome: string, estado: string, cpf: string, tentativas?: number) => {
			const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome, cpf, origem: 'HUB' })
			await criarLead({ clienteId: cliente.id, estado: 'NOVO' })
			await db.insert(jornada).values({ id: randomUUID(), clienteId: cliente.id, estado })
			if (tentativas) {
				const em = new Date()
				await db.insert(consultaSerasa).values({
					id: randomUUID(),
					cpf,
					resultado: 'FALHOU',
					consultadaEm: em,
					validaAte: em,
					tentativas,
					consentimento: true,
				})
			}
		}
		const linhaDe = async (nome: string) => (await ler()).leads.find(l => l.cliente === nome)

		it('reprovado: o motivo à vista, e a liberação manual', async () => {
			await comJornada('Reprovado', 'BLOQUEADO_CORRETOR', '52998224725')

			expect(await linhaDe('Reprovado')).toMatchObject({
				motivoDoBloqueio: 'Crédito reprovado na consulta',
				podeLiberar: true,
				creditoPendente: false,
			})
		})

		it('sem resposta: consulta pendente, e a liberação espera', async () => {
			await comJornada('Pendente', 'CPF_INFORMADO', '39053344705', 1)

			expect(await linhaDe('Pendente')).toMatchObject({
				motivoDoBloqueio: null,
				podeLiberar: false,
				creditoPendente: true,
			})
		})

		it('teto esgotado: o "Tentar de novo" some e a liberação manual volta', async () => {
			await comJornada('Esgotado', 'CPF_INFORMADO', '15350946056', TETO_DE_TENTATIVAS)

			expect(await linhaDe('Esgotado')).toMatchObject({ podeLiberar: true, creditoPendente: false })
		})

		it('sem jornada (bureau desligado): só a liberação manual', async () => {
			await lead('Sem bureau', 'NOVO')

			expect(await linhaDe('Sem bureau')).toMatchObject({
				motivoDoBloqueio: null,
				podeLiberar: true,
				creditoPendente: false,
			})
		})
	})

	it('em avaliação não tem para onde registrar: só liberar ou encerrar', async () => {
		await lead('Avaliação', 'EM_AVALIACAO')

		const { leads } = await ler()

		expect(leads[0]?.proximoContato).toBeNull()
		expect(leads[0]?.podeLiberar).toBe(true)
	})

	it('quem já tem negociação viva saiu da fila', async () => {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const unidade = await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Já comprando' })
		await criarLead({ clienteId: cliente.id, estado: 'CONTATO_PENDENTE' })
		await criarNegociacao({ clienteId: cliente.id, unidadeId: unidade.id, corretorId: CORRETOR_ID })

		const { leads, contagem } = await ler()

		expect(leads).toHaveLength(0)
		expect(contagem.TODOS).toBe(0)
	})

	it('ordena pela espera: o mais parado primeiro', async () => {
		await lead('Recente', 'CONTATO_PENDENTE', 1)
		await lead('Antigo', 'CONTATO_PENDENTE', 6)
		await lead('Meio', 'CONTATO_PENDENTE', 3)

		const { leads } = await ler()

		expect(leads.map(l => l.cliente)).toEqual(['Antigo', 'Meio', 'Recente'])
	})
})

/**
 * Review da #158: com o bureau desligado depois do cadastro, a consulta pendente nunca responde. O
 * "Tentar de novo" só recusaria; a linha oferece a liberação, que o `LiberarContinuacao` aceita.
 */
describe('hub · B02 com o bureau desligado', () => {
	let bed: TestBed

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, BUREAU_NAO_CONFIGURADO_REGISTRY],
			tables: TABELAS,
		})
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(() => bed.destroy())

	it('a consulta pendente vira liberação, sem "Tentar de novo"', async () => {
		const cliente = await criarCliente({
			corretorId: CORRETOR_ID,
			nome: 'Pendente',
			cpf: '39053344705',
			origem: 'HUB',
		})
		await criarLead({ clienteId: cliente.id, estado: 'NOVO' })
		await db.insert(jornada).values({ id: randomUUID(), clienteId: cliente.id, estado: 'CPF_INFORMADO' })

		const { leads } = await bed.resolve<LeadsDoCorretor>(LeadsDoCorretor).execute({}, corretor)

		expect(leads[0]).toMatchObject({ podeLiberar: true, creditoPendente: false })
	})
})
