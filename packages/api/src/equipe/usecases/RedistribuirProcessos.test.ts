import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import {
	type MockProcessosDoCorrespondente,
	ProcessosDoCorrespondente,
	RedistribuicaoRepository,
	UsuarioRepository,
} from '@equipe/repositories'
import { RedistribuirProcessos } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TABELAS, TestBed } from '@test/support'

const ADMIN = randomUUID()

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: ADMIN, email: 'admin@dwimoveisjp.com.br', papel },
})

describe('RedistribuirProcessos', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let processos: MockProcessosDoCorrespondente
	let auditoria: RedistribuicaoRepository
	let redistribuir: RedistribuirProcessos

	const criar = async (papel: Papel, sufixo: string, ajustar?: (u: Usuario) => void) => {
		const pessoa = Usuario.create({
			id: randomUUID(),
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}@dwimoveisjp.com.br`,
			papel,
		})
		ajustar?.(pessoa)
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		processos = testBed.resolve(ProcessosDoCorrespondente) as MockProcessosDoCorrespondente
		auditoria = testBed.resolve(RedistribuicaoRepository)
		redistribuir = testBed.resolve(RedistribuirProcessos)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('move um processo e registra origem, destino e autor', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')
		processos.semear('p1', origem.id.value)

		const { movidos } = await redistribuir.execute(
			{ processoIds: ['p1'], destinoId: destino.id.value },
			como(Papel.ADMIN_GERAL),
		)

		expect(movidos).toBe(1)
		expect(await auditoria.listarPorProcesso('p1')).toEqual([
			{ processoId: 'p1', origemId: origem.id.value, destinoId: destino.id.value, movidoPor: ADMIN },
		])
	})

	it('move em lote e a carga acompanha', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')
		processos.semear('p1', origem.id.value)
		processos.semear('p2', origem.id.value)

		await redistribuir.execute(
			{ processoIds: ['p1', 'p2'], destinoId: destino.id.value },
			como(Papel.ADMIN_GERAL),
		)

		const carga = await processos.contarAbertosPorCorrespondente([origem.id.value, destino.id.value])
		expect(carga.get(origem.id.value)).toBe(0)
		expect(carga.get(destino.id.value)).toBe(2)
	})

	it('um processo inválido no meio do lote não move nenhum, e não audita nada', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')
		processos.semear('p1', origem.id.value)

		const { error } = await tryCatchAsync(() =>
			redistribuir.execute(
				{ processoIds: ['p1', 'inexistente'], destinoId: destino.id.value },
				como(Papel.ADMIN_GERAL),
			),
		)

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')

		const carga = await processos.contarAbertosPorCorrespondente([origem.id.value, destino.id.value])
		expect(carga.get(origem.id.value)).toBe(1)
		expect(carga.get(destino.id.value)).toBe(0)
		expect(await auditoria.listarPorProcesso('p1')).toEqual([])
	})

	it('a carga listada bate com a contagem real depois de redistribuir', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')
		processos.semear('p1', origem.id.value)
		processos.semear('p2', origem.id.value)
		processos.semear('p3', origem.id.value)

		await redistribuir.execute(
			{ processoIds: ['p1', 'p2'], destinoId: destino.id.value },
			como(Papel.ADMIN_GERAL),
		)

		const carga = await processos.contarAbertosPorCorrespondente([origem.id.value, destino.id.value])
		expect(carga.get(origem.id.value)).toBe(1)
		expect(carga.get(destino.id.value)).toBe(2)
	})

	it('recusa destino que não existe', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		processos.semear('p1', origem.id.value)

		const { error } = await tryCatchAsync(() =>
			redistribuir.execute({ processoIds: ['p1'], destinoId: randomUUID() }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})

	it('recusa destino que não é correspondente ativo', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		const inativo = await criar(Papel.CORRESPONDENTE, 'inativo', u => u.desativar())
		processos.semear('p1', origem.id.value)

		for (const destino of [corretor, inativo]) {
			const { error } = await tryCatchAsync(() =>
				redistribuir.execute(
					{ processoIds: ['p1'], destinoId: destino.id.value },
					como(Papel.ADMIN_GERAL),
				),
			)

			expect((error as BaseError).code).toBe('DESTINO_INVALIDO')
		}
	})

	/** Indisponível sai do rodízio automático, e ainda assim pode receber na mão. */
	it('aceita destino indisponível: sair do rodízio não é sair da equipe', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const ferias = await criar(Papel.CORRESPONDENTE, 'ferias', u => u.definirDisponibilidade(false))
		processos.semear('p1', origem.id.value)

		const { movidos } = await redistribuir.execute(
			{ processoIds: ['p1'], destinoId: ferias.id.value },
			como(Papel.ADMIN_GERAL),
		)

		expect(movidos).toBe(1)
	})

	it('só o administrador geral redistribui', async () => {
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')

		for (const papel of [Papel.ADMIN_IMOVEIS, Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const { error } = await tryCatchAsync(() =>
				redistribuir.execute({ processoIds: ['p1'], destinoId: destino.id.value }, como(papel)),
			)

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('recusa lote vazio antes de abrir transação', async () => {
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')

		const { error } = await tryCatchAsync(() =>
			redistribuir.execute({ processoIds: [], destinoId: destino.id.value }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as Error).name).toBe('ZodError')
	})
})
