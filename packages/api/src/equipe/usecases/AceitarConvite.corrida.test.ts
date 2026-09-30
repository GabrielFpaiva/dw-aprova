import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite, hashDeToken } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository } from '@equipe/repositories'
import { AceitarConvite } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import { pool } from '@shared/db/drizzle'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, dadosDeCorretor, semearCorretores, TABELAS, TestBed } from '@test/support'

/**
 * Review da #101: o reenvio promete que o link antigo para de valer. O aceite trava a mesma linha
 * que o reenvio trava, então um aceite com o link antigo que chega durante o reenvio espera o
 * commit e, relendo a linha, já não acha o token.
 */
describe('aceite e reenvio do convite · Postgres', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
	})
	afterAll(() => bed.destroy())

	it('o link antigo, usado durante o reenvio, não entra', async () => {
		const { convite, token: antigo } = Convite.create({
			nome: 'Novato',
			email: 'novato@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
			dadosDoCorretor: dadosDeCorretor(),
			criadoPor: CORRETOR_ID,
		})
		await bed.resolve<ConviteRepository>(ConviteRepository).insert(convite)

		const conexao = await pool.connect()
		let resultado: Awaited<ReturnType<typeof tryCatchAsync>>
		try {
			// O reenvio em andamento: linha travada e hash já trocado, ainda sem commit.
			await conexao.query('begin')
			await conexao.query('select id from convite where id = $1 for update', [convite.id.value])
			await conexao.query('update convite set token_hash = $1 where id = $2', [
				hashDeToken('token-do-reenvio'),
				convite.id.value,
			])

			const aceite = tryCatchAsync(() =>
				bed
					.resolve<AceitarConvite>(AceitarConvite)
					.execute({ token: antigo, senha: 'uma-senha-bem-comprida-1234' }),
			)
			await new Promise(resolve => setTimeout(resolve, 300))
			await conexao.query('commit')
			resultado = await aceite
		} finally {
			conexao.release()
		}

		expect((resultado.error as BaseError).code).toBe('CONVITE_NAO_ENCONTRADO')
	})
})
