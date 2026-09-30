import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarUnidade,
	criarVisita,
	diasAtras,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { ZodError } from 'zod'
import { InteressesDoCorretor } from './InteressesDoCorretor'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('hub · B05 interesses do corretor', () => {
	let bed: TestBed
	let empreendimentoId: string
	let proximo = 0
	const ler = (input = {}, ctx = corretor) =>
		bed.resolve<InteressesDoCorretor>(InteressesDoCorretor).execute(input, ctx)

	const unidade = () =>
		criarUnidade(empreendimentoId, {
			bloco: 'T1',
			numero: String(1100 + proximo++),
			metragem: '61.00',
			valor: '281000.00',
		})

	/** Um interesse da carteira dele, no estado pedido. */
	const interesse = async (
		nome: string,
		estado: 'RECEBIDO' | 'CONTATO_REALIZADO' | 'VISITA_AGENDADA' | 'UNIDADE_ESCOLHIDA' | 'CONVERTIDO',
		dias = 0,
	) => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome })
		const u = await unidade()
		return {
			cliente,
			unidade: u,
			interesse: await criarInteresse({
				clienteId: cliente.id,
				unidadeId: u.id,
				corretorId: CORRETOR_ID,
				estado,
				updatedAt: diasAtras(dias),
			}),
		}
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		empreendimentoId = (await criarEmpreendimento({ nome: 'Vista Norte' })).id
		proximo = 0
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

	it('traz os ativos da carteira dele, com a unidade descrita como no pen', async () => {
		await interesse('Letícia Prado', 'RECEBIDO')
		const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })
		await criarInteresse({
			clienteId: deOutro.id,
			unidadeId: (await unidade()).id,
			corretorId: OUTRO_CORRETOR,
			estado: 'RECEBIDO',
		})

		const { interesses } = await ler()

		expect(interesses).toHaveLength(1)
		expect(interesses[0]?.cliente).toBe('Letícia Prado')
		expect(interesses[0]?.unidade).toBe('Vista Norte · T1 · 1100')
		expect(interesses[0]?.metragem).toBe('61.00')
		expect(interesses[0]?.valor).toBe('281000.00')
	})

	it('os encerrados ficam de fora, e só aparecem quando pedidos', async () => {
		await interesse('Ativo', 'RECEBIDO')
		await interesse('Encerrado', 'CONVERTIDO')

		const ativos = await ler()
		const encerrados = await ler({ encerrados: true })

		expect(ativos.interesses.map(i => i.cliente)).toEqual(['Ativo'])
		expect(encerrados.interesses.map(i => i.cliente)).toEqual(['Encerrado'])
	})

	it('conta como novo o que ainda espera o primeiro contato', async () => {
		await interesse('Novo 1', 'RECEBIDO')
		await interesse('Novo 2', 'RECEBIDO')
		await interesse('Já falado', 'CONTATO_REALIZADO')

		const { novos } = await ler()

		expect(novos).toBe(2)
	})

	it('a visita agendada vem junto: é ela que a linha reagenda ou cancela', async () => {
		const { cliente, unidade: u, interesse: i } = await interesse('Ricardo Alencar', 'VISITA_AGENDADA')
		const inicioEm = new Date('2026-09-25T19:00:00Z')
		await criarVisita({
			interesseId: i.id,
			clienteId: cliente.id,
			unidadeId: u.id,
			corretorId: CORRETOR_ID,
			inicioEm,
			local: 'Estande de vendas',
		})

		const { interesses } = await ler()

		expect(interesses[0]?.visita?.inicioEm).toEqual(inicioEm)
		expect(interesses[0]?.visita?.local).toBe('Estande de vendas')
	})

	it('visita cancelada não conta: a linha volta a poder agendar', async () => {
		const { cliente, unidade: u, interesse: i } = await interesse('Desmarcou', 'VISITA_AGENDADA')
		await criarVisita({
			interesseId: i.id,
			clienteId: cliente.id,
			unidadeId: u.id,
			corretorId: CORRETOR_ID,
			inicioEm: new Date('2026-09-25T19:00:00Z'),
			estado: 'CANCELADA',
			encerradaEm: new Date(),
		})

		const { interesses } = await ler()

		expect(interesses[0]?.visita).toBeNull()
	})

	it('ordena pelo tempo desde a manifestação: o mais antigo primeiro', async () => {
		await interesse('Recente', 'RECEBIDO', 0)
		await interesse('Antigo', 'RECEBIDO', 5)
		await interesse('Meio', 'RECEBIDO', 2)

		const { interesses } = await ler()

		expect(interesses.map(i => i.cliente)).toEqual(['Antigo', 'Meio', 'Recente'])
	})

	/** Task 20: o seletor "Todos os empreendimentos" da B05 recorta no servidor. */
	describe('o filtro de empreendimento', () => {
		it('recorta a lista e os novos, e as opções são os empreendimentos da fila dele', async () => {
			await interesse('Do Vista', 'RECEBIDO')
			const outro = await criarEmpreendimento({ nome: 'Alto da Serra' })
			const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Da Serra' })
			await criarInteresse({
				clienteId: cliente.id,
				unidadeId: (await criarUnidade(outro.id, { bloco: 'A', numero: '101' })).id,
				corretorId: CORRETOR_ID,
				estado: 'CONTATO_REALIZADO',
			})
			// Empreendimento só com interesse de outro corretor não vira opção.
			const alheio = await criarEmpreendimento({ nome: 'De Outro' })
			const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'Alheio' })
			await criarInteresse({
				clienteId: deOutro.id,
				unidadeId: (await criarUnidade(alheio.id, { bloco: 'B', numero: '1' })).id,
				corretorId: OUTRO_CORRETOR,
				estado: 'RECEBIDO',
			})

			const todos = await ler()
			expect(todos.empreendimentos).toEqual([
				{ id: outro.id, nome: 'Alto da Serra' },
				{ id: empreendimentoId, nome: 'Vista Norte' },
			])

			const daSerra = await ler({ empreendimentoId: outro.id })
			expect(daSerra.interesses.map(i => i.cliente)).toEqual(['Da Serra'])
			expect(daSerra.novos).toBe(0)
			// as opções não encolhem com o filtro: dá para trocar de um para o outro
			expect(daSerra.empreendimentos).toHaveLength(2)
		})

		it('empreendimento que não é uuid é recusado', async () => {
			const { error } = await tryCatchAsync(() => ler({ empreendimentoId: 'vista' }))
			expect(error).toBeInstanceOf(ZodError)
		})
	})
})
