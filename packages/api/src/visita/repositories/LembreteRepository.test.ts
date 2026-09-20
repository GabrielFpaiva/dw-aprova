import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { Visita } from '@visita/entities'
import { EstadoLembrete, TipoLembrete } from '@visita/enums'
import { lembretesDevidos } from '@visita/objects'
import { INSTANCE_REGISTRY } from '@visita/registry'
import { LembreteRepository } from './LembreteRepository'
import { VisitaRepository } from './VisitaRepository'

/**
 * `interesse_cliente_unidade_ativo_unico` é único parcial em `(cliente_id, unidade_id)`
 * sobre os estados vivos do interesse. `comVisita()` cria um interesse vivo a cada chamada,
 * então o teste que chama duas vezes precisa de unidades diferentes — senão o segundo
 * `save()` do interesse estoura o índice antes de o teste chegar onde queria. Mesmo padrão
 * de `VisitaRepository.test.ts`.
 */
const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'
const DAQUI_A_TRES_DIAS = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)

describe('LembreteRepository', () => {
	let testBed: TestBed
	let lembretes: LembreteRepository
	let visitas: VisitaRepository
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		lembretes = testBed.resolve(LembreteRepository)
		visitas = testBed.resolve(VisitaRepository)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const comVisita = async (unidadeId = UNIDADE_A) => {
		const interesse = Interesse.criar({ clienteId: CLIENTE_ID, unidadeId, corretorId: CORRETOR_ID })
		interesse.avancar()
		await interesses.save(interesse)

		const visita = Visita.criar({
			interesseId: interesse.id.value,
			clienteId: CLIENTE_ID,
			unidadeId,
			corretorId: CORRETOR_ID,
			inicioEm: DAQUI_A_TRES_DIAS,
			local: 'Estande de vendas',
		})
		await visitas.save(visita)
		return visita.id.value
	}

	it('agenda a fila e devolve os pendentes na ordem de envio', async () => {
		const visitaId = await comVisita()
		await lembretes.agendar(visitaId, lembretesDevidos(TipoLembrete.CONFIRMACAO, DAQUI_A_TRES_DIAS))

		const pendentes = await lembretes.pendentesDaVisita(visitaId)
		expect(pendentes.map(l => l.tipo)).toEqual([
			TipoLembrete.CONFIRMACAO,
			TipoLembrete.LEMBRETE_24H,
			TipoLembrete.LEMBRETE_2H,
		])
		expect(pendentes.every(l => l.estado === EstadoLembrete.PENDENTE)).toBe(true)
	})

	it('cancelar pendentes esvazia a fila daquela visita sem apagar linha', async () => {
		const visitaId = await comVisita()
		await lembretes.agendar(visitaId, lembretesDevidos(TipoLembrete.CONFIRMACAO, DAQUI_A_TRES_DIAS))

		await lembretes.cancelarPendentes(visitaId)

		expect(await lembretes.pendentesDaVisita(visitaId)).toHaveLength(0)
	})

	it('cancelar pendentes não encosta na fila de outra visita', async () => {
		const primeira = await comVisita(UNIDADE_A)
		const segunda = await comVisita(UNIDADE_B)
		await lembretes.agendar(primeira, lembretesDevidos(TipoLembrete.CONFIRMACAO, DAQUI_A_TRES_DIAS))
		await lembretes.agendar(segunda, lembretesDevidos(TipoLembrete.CONFIRMACAO, DAQUI_A_TRES_DIAS))

		await lembretes.cancelarPendentes(primeira)

		expect(await lembretes.pendentesDaVisita(segunda)).toHaveLength(3)
	})

	it('agendar lista vazia não escreve nada', async () => {
		const visitaId = await comVisita()
		await lembretes.agendar(visitaId, [])

		expect(await lembretes.pendentesDaVisita(visitaId)).toHaveLength(0)
	})
})
