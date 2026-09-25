import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { CarteiraDoCorretor, UsuarioRepository } from '@equipe/repositories'
import { DesativarUsuario, TransferirCarteira } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import { db, pool } from '@shared/db/drizzle'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { sql } from 'drizzle-orm'

const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }
const corretorDoCliente = async (id: string) =>
	(await db.execute<{ corretor_id: string }>(sql`select corretor_id from cliente where id = ${id}`)).rows[0]
		?.corretor_id
const cpfNovo = () => String(Math.floor(Math.random() * 1e11)).padStart(11, '7')

/**
 * Review da #79: a carteira não pode ganhar linha nova de um corretor que está saindo, nem ir para
 * um destino que está saindo. A desativação e a transferência travam a linha do usuário, e o banco
 * recusa carteira em nome de corretor inativo (migration 0038).
 */
describe('carteira e saída do corretor · Postgres', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('um cadastro em andamento termina antes, e o cliente novo vai junto com a carteira', async () => {
		await criarCliente({ corretorId: CORRETOR_ID })
		const conexao = await pool.connect()
		const novo = randomUUID()
		try {
			await conexao.query('begin')
			await conexao.query('insert into cliente (id, cpf, nome, corretor_id) values ($1, $2, $3, $4)', [
				novo,
				cpfNovo(),
				'Chegou agora',
				CORRETOR_ID,
			])

			const desativacao = bed
				.resolve<DesativarUsuario>(DesativarUsuario)
				.execute({ id: CORRETOR_ID, ativo: false, destinoId: OUTRO_CORRETOR }, dono)
			await new Promise(resolve => setTimeout(resolve, 300))
			await conexao.query('commit')
			await desativacao
		} finally {
			conexao.release()
		}

		expect(await corretorDoCliente(novo)).toBe(OUTRO_CORRETOR)
		expect(await bed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor).tamanho(CORRETOR_ID)).toBe(0)
	})

	it('o banco recusa carteira nova em nome de corretor inativo', async () => {
		await db.execute(sql`update usuario set ativo = false where id = ${CORRETOR_ID}`)

		const { error } = await tryCatchAsync(() => criarCliente({ corretorId: CORRETOR_ID }))

		expect(String((error as Error)?.cause ?? error)).toMatch(/corretor inativo/)
	})

	it('a transferência trava o destino: uma saída do destino em andamento espera, e depois vê a carteira', async () => {
		await criarCliente({ corretorId: CORRETOR_ID })
		const terceiro = randomUUID()
		await db.execute(
			sql`insert into auth.users (id, email) values (${terceiro}, ${`t-${terceiro}@dw.com`}) on conflict do nothing`,
		)
		await db.execute(
			sql`insert into usuario (id, nome, email, papel, ativo) values (${terceiro}, 'Terceiro', ${`t-${terceiro}@dw.com`}, 'CORRETOR', true)`,
		)

		const transferencia = db.transaction(async tx => {
			const feito = await bed
				.resolve<TransferirCarteira>(TransferirCarteira)
				.execute({ id: CORRETOR_ID, destinoId: OUTRO_CORRETOR }, { ...dono, tx })
			await new Promise(resolve => setTimeout(resolve, 300))
			return feito
		})
		await new Promise(resolve => setTimeout(resolve, 100))
		const saidaDoDestino = tryCatchAsync(() =>
			bed.resolve<DesativarUsuario>(DesativarUsuario).execute({ id: OUTRO_CORRETOR, ativo: false }, dono),
		)

		await transferencia
		const { error } = await saidaDoDestino
		expect((error as { code?: string })?.code).toBe('CARTEIRA_SEM_DESTINO')
		expect((await bed.resolve<UsuarioRepository>(UsuarioRepository).findById(OUTRO_CORRETOR))?.ativo).toBe(
			true,
		)
	})

	/**
	 * Review da #83: a saída com destino trava as duas linhas na ordem do id, como a transferência.
	 * Aqui uma transação já segura o destino (o de id menor) e depois pede quem sai: se a saída
	 * travasse quem sai primeiro, as duas se esperariam em círculo e o Postgres mataria uma.
	 */
	it('a saída com destino não trava em círculo com uma transferência cruzada', async () => {
		const [menor, maior] = [CORRETOR_ID, OUTRO_CORRETOR].sort() as [string, string]
		await criarCliente({ corretorId: maior })
		const conexao = await pool.connect()
		try {
			await conexao.query('begin')
			await conexao.query("set local lock_timeout = '3s'")
			await conexao.query('select id from usuario where id = $1 for update', [menor])

			const saida = tryCatchAsync(() =>
				bed
					.resolve<DesativarUsuario>(DesativarUsuario)
					.execute({ id: maior, ativo: false, destinoId: menor }, dono),
			)
			await new Promise(resolve => setTimeout(resolve, 300))
			const cruzada = await tryCatchAsync(() =>
				conexao.query('select id from usuario where id = $1 for update', [maior]),
			)
			await conexao.query(cruzada.error ? 'rollback' : 'commit')

			expect(cruzada.error).toBeNull()
			expect((await saida).error).toBeNull()
		} finally {
			conexao.release()
		}

		expect(await bed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor).tamanho(maior)).toBe(0)
		expect((await bed.resolve<UsuarioRepository>(UsuarioRepository).findById(maior))?.ativo).toBe(false)
	})
})
