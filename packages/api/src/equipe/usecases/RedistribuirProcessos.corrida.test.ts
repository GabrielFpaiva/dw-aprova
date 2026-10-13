import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { RedistribuirProcessos } from '@equipe/usecases'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { db, pool } from '@shared/db/drizzle'
import { negociacao as negociacaoTabela, usuario } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRETOR_ID,
	semearCliente,
	semearContaDeAcesso,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'

const ORIGEM = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'
const DESTINO = '7e2d3c4b-5a69-4877-8869-5b4c3d2e1f0a'
const OUTRO = '6d3c4b5a-6978-4866-8958-4c3d2e1f0a9b'
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/**
 * Review da #256 (seção 1 da `revisar-pr`, "Trava de linha pela metade"): o "Redistribuir" pela origem lia os
 * abertos sem travar a origem. Uma desativação da origem (que a trava) ou outro Gerente movendo um processo
 * dela com a tela aberta: depois do commit dele, o "Redistribuir" levava o processo de novo, por cima. Agora
 * origem e destino são travados na ordem do id, como no `DesativarUsuario`, e só então os abertos são lidos.
 */
describe('RedistribuirProcessos pela origem · corrida no Postgres', () => {
	let testBed: TestBed
	let negociacoes: NegociacaoRepository
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [EQUIPE_REGISTRY, NEGOCIACAO_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		negociacoes = testBed.resolve(NegociacaoRepository)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		for (const [id, nome, papel] of [
			[ORIGEM, 'Correspondente Origem', Papel.CORRESPONDENTE],
			[DESTINO, 'Correspondente Destino', Papel.CORRESPONDENTE],
			[OUTRO, 'Correspondente Outro', Papel.CORRESPONDENTE],
			[ADMIN_ID, 'Gerente de Teste', Papel.GERENTE],
		] as const) {
			await semearContaDeAcesso(id)
			await db.insert(usuario).values({
				id,
				nome,
				email: `${nome.toLowerCase().replace(/ /g, '.')}@dwimoveisjp.com.br`,
				papel,
			})
		}
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const CPFS = ['52998224725', '15350946056']
	const negociacaoDa = async (correspondenteId: string, numero: string, cpf: string) => {
		const clienteId = await semearCliente(randomUUID(), cpf)
		const unidadeId = await semearUnidade(randomUUID(), { numero })
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)
		const n = Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId,
		})
		await negociacoes.save(n)
		return n.id.value
	}
	const correspondenteDe = async (id: string) =>
		(await db.select().from(negociacaoTabela).where(eq(negociacaoTabela.id, id)))[0]?.correspondenteId

	it('quem segura a origem e move um processo dela: depois do commit, o "Redistribuir" não o leva de volta', async () => {
		const movidoPorFora = await negociacaoDa(ORIGEM, '101', CPFS[0] as string)
		const fica = await negociacaoDa(ORIGEM, '102', CPFS[1] as string)

		// a outra transação: segura a origem, como a desativação dela, e passa um processo ao OUTRO
		const fora = await pool.connect()
		let resultado: PromiseSettledResult<{ movidos: number }> | undefined
		try {
			await fora.query('begin')
			await fora.query('select id from usuario where id = $1 for update', [ORIGEM])
			await fora.query('update negociacao set correspondente_id = $1 where id = $2', [OUTRO, movidoPorFora])

			const redistribuindo = testBed
				.resolve<RedistribuirProcessos>(RedistribuirProcessos)
				.execute({ origemId: ORIGEM, destinoId: DESTINO }, gerente)
			await Bun.sleep(300)
			await fora.query('commit')
			;[resultado] = await Promise.allSettled([redistribuindo])
		} finally {
			fora.release()
		}

		expect(resultado?.status).toBe('fulfilled')
		expect((resultado as PromiseFulfilledResult<{ movidos: number }>).value.movidos).toBe(1)
		expect(await correspondenteDe(movidoPorFora)).toBe(OUTRO)
		expect(await correspondenteDe(fica)).toBe(DESTINO)
	})

	/**
	 * Review da #256 (Codex, P1): quem move pela lista (a tela 66/67, `processoIds`) não trava a origem. A trava
	 * da origem não o segura: o "Redistribuir" lia a lista antes do commit dele e depois movia pelo id, sem
	 * conferir de quem a linha era, tirando o processo do dono novo. Agora as linhas são lidas `for update`
	 * pela origem e o `update` exige a origem esperada.
	 */
	it('quem move pela lista sem travar a origem: o processo dele não é levado de volta', async () => {
		const movidoPorFora = await negociacaoDa(ORIGEM, '101', CPFS[0] as string)
		const fica = await negociacaoDa(ORIGEM, '102', CPFS[1] as string)

		const fora = await pool.connect()
		let resultado: PromiseSettledResult<{ movidos: number }> | undefined
		try {
			await fora.query('begin')
			// só a linha do processo, como o `transferir` da lista; a origem fica livre
			await fora.query('update negociacao set correspondente_id = $1 where id = $2', [OUTRO, movidoPorFora])

			const redistribuindo = testBed
				.resolve<RedistribuirProcessos>(RedistribuirProcessos)
				.execute({ origemId: ORIGEM, destinoId: DESTINO }, gerente)
			await Bun.sleep(300)
			await fora.query('commit')
			;[resultado] = await Promise.allSettled([redistribuindo])
		} finally {
			fora.release()
		}

		expect(resultado?.status).toBe('fulfilled')
		expect((resultado as PromiseFulfilledResult<{ movidos: number }>).value.movidos).toBe(1)
		expect(await correspondenteDe(movidoPorFora)).toBe(OUTRO)
		expect(await correspondenteDe(fica)).toBe(DESTINO)
	})
})
