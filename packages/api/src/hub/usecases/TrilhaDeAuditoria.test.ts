import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarEvento,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import type { InjectionToken } from 'tsyringe-neo'
import { TrilhaDeAuditoria } from './TrilhaDeAuditoria'

/** Hub sem admin: o Dono vê, não opera (decisão 11). */
const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')

describe('hub · A12 auditoria', () => {
	let bed: TestBed
	const ler = (input: object = {}) => bed.resolve<TrilhaDeAuditoria>(TrilhaDeAuditoria).execute(input, dono)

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

	it('o período padrão é a última semana, do mais recente para o mais antigo', async () => {
		await criarEvento({ acao: 'baixar_documento', em: diasAtras(1, AGORA) })
		await criarEvento({ acao: 'aprovar_solicitacao', em: diasAtras(0.2, AGORA) })
		await criarEvento({ acao: 'iniciar_negociacao', em: diasAtras(30, AGORA) })

		const tela = await ler()

		expect(tela.eventos.map(e => e.acao)).toEqual(['aprovar_solicitacao', 'baixar_documento'])
		expect(tela.total).toBe(2)
	})

	it('o evento leva o autor e o papel que a própria linha guardou, mais o cliente quando há', async () => {
		const ana = await criarCliente({ nome: 'Ana Paula Santos' })
		await criarEvento({
			acao: 'baixar_documento',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			autorNome: 'Rodrigo Caldas',
			autorPapel: 'CORRESPONDENTE',
			clienteId: ana.id,
			entidade: 'documento',
			dados: { tipo: 'COMPROVANTE_RESIDENCIA', finalidade: 'ENVIAR_CAIXA', descricao: null },
			em: diasAtras(0.1, AGORA),
		})

		const { eventos } = await ler()

		expect(eventos[0]).toMatchObject({
			acao: 'baixar_documento',
			autor: 'Rodrigo Caldas',
			papel: 'CORRESPONDENTE',
			cliente: 'Ana Paula Santos',
			entidade: 'documento',
			dados: { tipo: 'COMPROVANTE_RESIDENCIA', finalidade: 'ENVIAR_CAIXA', descricao: null },
		})
		expect(eventos[0]?.em).toEqual(diasAtras(0.1, AGORA))
	})

	it('evento do sistema não tem autor: a tela mostra "Sistema"', async () => {
		await criarEvento({ acao: 'escolher_correspondente', autorTipo: 'SISTEMA', em: diasAtras(0.1, AGORA) })

		expect((await ler()).eventos[0]).toMatchObject({ autor: null, papel: null })
	})

	it('filtra por período, por pessoa e por papel', async () => {
		await criarEvento({
			acao: 'aprovar_documento',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			autorPapel: 'CORRETOR',
			em: diasAtras(10, AGORA),
		})
		await criarEvento({
			acao: 'aprovar_documento',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			autorPapel: 'DONO',
			em: diasAtras(10, AGORA),
		})

		const periodo = { de: diasAtras(15, AGORA).toISOString(), ate: AGORA.toISOString() }

		expect((await ler(periodo)).eventos).toHaveLength(2)
		expect((await ler({ ...periodo, autorId: CORRETOR_ID })).eventos).toHaveLength(1)
		expect((await ler({ ...periodo, papel: 'DONO' })).eventos).toHaveLength(1)
	})

	/** A 0036 não toca `evento_auditoria`: o evento de antes da fase 2 guarda o papel da época. */
	it('filtra também pelo papel de admin que os eventos antigos guardaram', async () => {
		await criarEvento({
			acao: 'aprovar_documento',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			autorPapel: 'ADMIN_GERAL',
			em: diasAtras(10, AGORA),
		})
		const periodo = { de: diasAtras(15, AGORA).toISOString(), ate: AGORA.toISOString() }

		expect((await ler({ ...periodo, papel: 'ADMIN_GERAL' })).eventos).toHaveLength(1)
		expect((await ler({ ...periodo, papel: 'ADMIN_IMOVEIS' })).eventos).toHaveLength(0)
	})
})
