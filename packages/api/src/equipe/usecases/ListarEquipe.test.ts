import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import {
	type MockProcessosDoCorrespondente,
	ProcessosDoCorrespondente,
	UsuarioRepository,
} from '@equipe/repositories'
import { ListarEquipe } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { DADOS_DE_CORRETOR, dadosDeCorretor, TABELAS, TestBed } from '@test/support'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: randomUUID(), email: 'quem@dwimoveisjp.com.br', papel },
})

/** Modo `mock`: a carga só existe contra o `MockProcessosDoCorrespondente`. */
describe('ListarEquipe', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let processos: MockProcessosDoCorrespondente
	let listar: ListarEquipe

	const criar = async (papel: Papel, sufixo: string): Promise<Usuario> => {
		const pessoa = Usuario.create({
			id: randomUUID(),
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}@dwimoveisjp.com.br`,
			papel,
		})
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		processos = testBed.resolve(ProcessosDoCorrespondente) as MockProcessosDoCorrespondente
		listar = testBed.resolve(ListarEquipe)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('lista a equipe com papel e código', async () => {
		const corretor = await criar(Papel.CORRETOR, 'a')

		const { equipe } = await listar.execute({}, como(Papel.GERENTE))

		expect(equipe).toHaveLength(1)
		expect(equipe[0]?.papel).toBe(Papel.CORRETOR)
		expect(equipe[0]?.codigoCorretor).toBe(corretor.codigoCorretor?.value ?? null)
	})

	it('lista o CRECI e o WhatsApp do corretor, e nulos para quem não os tem', async () => {
		await usuarios.insert(
			Usuario.create({
				id: randomUUID(),
				nome: 'Pessoa a',
				email: 'a@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				dadosDoCorretor: dadosDeCorretor(),
			}),
		)
		await criar(Papel.CORRESPONDENTE, 'b')

		const { equipe } = await listar.execute({}, como(Papel.GERENTE))

		expect(equipe.map(p => [p.creci, p.whatsapp])).toEqual([
			[DADOS_DE_CORRETOR.creci, DADOS_DE_CORRETOR.whatsapp],
			[null, null],
		])
		expect(equipe[0]).not.toHaveProperty('cpf')
	})

	/**
	 * A troca de papel não apaga os dados do convite (`Usuario.trocarPapel`): se voltar a corretor,
	 * o CRECI continua lá. A lista é que não os mostra fora do papel, para o gerente promovido não
	 * aparecer com CRECI como se ainda fosse corretor.
	 */
	it('o corretor promovido guarda os dados, mas a lista não os mostra fora do papel', async () => {
		const promovido = Usuario.create({
			id: randomUUID(),
			nome: 'Pessoa a',
			email: 'a@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
			dadosDoCorretor: dadosDeCorretor(),
		})
		promovido.trocarPapel(Papel.GERENTE)
		await usuarios.insert(promovido)

		const { equipe } = await listar.execute({}, como(Papel.GERENTE))

		expect((await usuarios.findById(promovido.id.value))?.dadosDoCorretor?.creci).toBe(
			DADOS_DE_CORRETOR.creci,
		)
		// o WhatsApp é de todo papel desde a task 92: o do promovido continua na lista
		expect(equipe.map(p => [p.papel, p.creci, p.whatsapp])).toEqual([
			[Papel.GERENTE, null, DADOS_DE_CORRETOR.whatsapp],
		])
	})

	/** Task 92 (reunião de 08/10): todo papel tem WhatsApp, e a lista da equipe o mostra. */
	it('lista o WhatsApp de quem não é corretor', async () => {
		await usuarios.insert(
			Usuario.create({
				id: randomUUID(),
				nome: 'Pessoa c',
				email: 'c@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				whatsapp: '83988887777',
			}),
		)

		const { equipe } = await listar.execute({}, como(Papel.GERENTE))

		expect(equipe.map(p => [p.creci, p.whatsapp])).toEqual([[null, '83988887777']])
	})

	it('a carga listada é a contagem real de processos abertos', async () => {
		const correspondente = await criar(Papel.CORRESPONDENTE, 'b')
		processos.semear('p1', correspondente.id.value)
		processos.semear('p2', correspondente.id.value)
		processos.semear('p3', correspondente.id.value, false)

		const { equipe } = await listar.execute({}, como(Papel.GERENTE))

		expect(equipe[0]?.carga).toBe(2)
	})

	it('quem não é correspondente tem carga zero, não nula', async () => {
		await criar(Papel.CORRETOR, 'c')

		const { equipe } = await listar.execute({}, como(Papel.GERENTE))

		expect(equipe[0]?.carga).toBe(0)
	})

	it('só o Gerente vê a equipe', async () => {
		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const { error } = await tryCatchAsync(() => listar.execute({}, como(papel)))

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})
})

/**
 * `papel` é `varchar`, e `buscarPerfilNoBanco` já avisa que o valor pode ter vindo por fora.
 * Uma linha com `CLIENTE` fazia o schema de saída recusar a resposta inteira: a tela A11
 * quebrava com `ENTRADA_INVALIDA` por causa de uma linha, e não escondia só aquela.
 */
describe('ListarEquipe com papel que não é do Hub', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let listar: ListarEquipe

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		listar = testBed.resolve(ListarEquipe)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('a listagem não quebra, e omite quem não opera o Hub', async () => {
		await usuarios.insert(
			Usuario.create({
				id: randomUUID(),
				nome: 'Corretor',
				email: `c-${randomUUID()}@dw.com`,
				papel: Papel.CORRETOR,
			}),
		)
		await usuarios.insert(
			Usuario.create({
				id: randomUUID(),
				nome: 'Cliente',
				email: `x-${randomUUID()}@dw.com`,
				papel: Papel.CLIENTE,
			}),
		)

		const { equipe } = await listar.execute({}, como(Papel.GERENTE))

		expect(equipe).toHaveLength(1)
		expect(equipe[0]?.papel).toBe(Papel.CORRETOR)
	})

	/** A migration 0036 deixa a conta inativa `ADMIN_IMOVEIS` como estava: o papel sumiu do enum. */
	it('uma conta antiga ADMIN_IMOVEIS, inativa, não derruba a lista', async () => {
		const antiga = Usuario.create({
			id: randomUUID(),
			nome: 'Estoque',
			email: `e-${randomUUID()}@dw.com`,
			papel: 'ADMIN_IMOVEIS' as Papel,
		})
		antiga.desativar()
		await usuarios.insert(antiga)
		await usuarios.insert(
			Usuario.create({
				id: randomUUID(),
				nome: 'Gerente',
				email: `d-${randomUUID()}@dw.com`,
				papel: Papel.GERENTE,
			}),
		)

		const { equipe } = await listar.execute({}, como(Papel.GERENTE))

		expect(equipe.map(m => m.papel)).toEqual([Papel.GERENTE])
	})
})
