import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import {
	type MockProcessosDoCorrespondente,
	ProcessosDoCorrespondente,
	UsuarioRepository,
} from '@equipe/repositories'
import { EscolherCorrespondente, escolherCorrespondente } from '@equipe/usecases'
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TABELAS, TestBed } from '@test/support'

const corretor = (): { usuario: AuthenticatedUser } => ({
	usuario: { id: randomUUID(), email: 'corretor@dwimoveisjp.com.br', papel: Papel.CORRETOR },
})

describe('EscolherCorrespondente', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let processos: MockProcessosDoCorrespondente
	let escolher: EscolherCorrespondente

	const criar = async (sufixo: string, ajustar?: (u: Usuario) => void): Promise<Usuario> => {
		const pessoa = Usuario.create({
			id: randomUUID(),
			nome: `Correspondente ${sufixo}`,
			email: `${sufixo}@dwimoveisjp.com.br`,
			papel: Papel.CORRESPONDENTE,
		})
		ajustar?.(pessoa)
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		processos = testBed.resolve(ProcessosDoCorrespondente) as MockProcessosDoCorrespondente
		escolher = testBed.resolve(EscolherCorrespondente)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('escolhe quem tem menos processos abertos', async () => {
		const carregado = await criar('carregado')
		const leve = await criar('leve')
		processos.semear('p1', carregado.id.value)
		processos.semear('p2', carregado.id.value)
		processos.semear('p3', leve.id.value)

		const { correspondenteId } = await escolher.execute({}, corretor())

		expect(correspondenteId).toBe(leve.id.value)
	})

	it('processo encerrado não conta como carga', async () => {
		const a = await criar('a')
		const b = await criar('b')
		processos.semear('p1', a.id.value, false)
		processos.semear('p2', b.id.value)

		const { correspondenteId } = await escolher.execute({}, corretor())

		expect(correspondenteId).toBe(a.id.value)
	})

	it('com empate, o escolhido sai do conjunto dos empatados', async () => {
		const a = await criar('a')
		const b = await criar('b')
		const empatados = new Set([a.id.value, b.id.value])

		for (let i = 0; i < 20; i++) {
			const { correspondenteId } = await escolher.execute({}, corretor())
			expect(empatados.has(correspondenteId)).toBe(true)
		}
	})

	/**
	 * Um sorteio que sempre devolve o mesmo passaria no teste acima. Com dois empatados, 50
	 * execuções saírem todas iguais tem probabilidade 2⁻⁴⁹ — se este teste falhar, o
	 * desempate não está sorteando.
	 */
	it('com empate, o desempate é sorteio e não ordem fixa', async () => {
		const a = await criar('a')
		const b = await criar('b')

		const vencedores = new Set<string>()
		for (let i = 0; i < 50; i++) {
			vencedores.add((await escolher.execute({}, corretor())).correspondenteId)
		}

		expect(vencedores.size).toBe(2)
		expect(vencedores.has(a.id.value)).toBe(true)
		expect(vencedores.has(b.id.value)).toBe(true)
	})

	it('correspondente indisponível nunca é escolhido, mesmo sem carga nenhuma', async () => {
		const disponivel = await criar('disponivel')
		await criar('indisponivel', u => u.definirDisponibilidade(false))
		processos.semear('p1', disponivel.id.value)

		const { correspondenteId } = await escolher.execute({}, corretor())

		expect(correspondenteId).toBe(disponivel.id.value)
	})

	it('correspondente inativo nunca é escolhido', async () => {
		const ativo = await criar('ativo')
		await criar('inativo', u => u.desativar())
		processos.semear('p1', ativo.id.value)

		const { correspondenteId } = await escolher.execute({}, corretor())

		expect(correspondenteId).toBe(ativo.id.value)
	})

	it('sem ninguém disponível responde o código próprio, e não 500 nem alguém inativo', async () => {
		await criar('inativo', u => u.desativar())
		await criar('indisponivel', u => u.definirDisponibilidade(false))

		const { error } = await tryCatchAsync(() => escolher.execute({}, corretor()))

		expect((error as BaseError).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
	})

	describe('a função extraída (task 106.5, E-5)', () => {
		const repos = () => ({
			usuarios,
			processos,
			preAnalises: testBed.resolve<PreAnaliseRepository>(PreAnaliseRepository),
		})

		it('dá o mesmo resultado que o Handler, sem passar pela sessão', async () => {
			const carregado = await criar('carregado')
			const leve = await criar('leve')
			await criar('indisponivel', u => u.definirDisponibilidade(false))
			processos.semear('p1', carregado.id.value)

			const doHandler = (await escolher.execute({}, corretor())).correspondenteId
			const daFuncao = await escolherCorrespondente(repos())

			expect(doHandler).toBe(leve.id.value)
			expect(daFuncao).toBe(doHandler)
		})

		it('sem ninguém disponível devolve null, onde o Handler responde SEM_CORRESPONDENTE_DISPONIVEL', async () => {
			await criar('inativo', u => u.desativar())

			const { error } = await tryCatchAsync(() => escolher.execute({}, corretor()))

			expect((error as BaseError).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
			expect(await escolherCorrespondente(repos())).toBeNull()
		})

		it('a carga injetada substitui a carga padrão (processos e pré-análises)', async () => {
			const a = await criar('a')
			const b = await criar('b')
			processos.semear('p1', b.id.value)

			const escolhido = await escolherCorrespondente(repos(), {
				contarCarga: async ids => new Map(ids.map(id => [id, id === a.id.value ? 5 : 0])),
			})

			expect(escolhido).toBe(b.id.value)
		})
	})

	it('exige sessão: quem chama é o usecase da negociação, com o ctx dele', async () => {
		await criar('a')

		const { error } = await tryCatchAsync(() => escolher.execute({}, {}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})
