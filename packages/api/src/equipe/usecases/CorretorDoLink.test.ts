import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { CorretorDoLink } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import { TABELAS, TestBed } from '@test/support'

/**
 * O corretor do link por onde a pessoa chegou (task 60). Até a task 60 era o `EscolherCorretor`, que sem
 * código sorteava o de menos clientes; agora sem código não há corretor, e o lead espera o Gerente.
 */
describe('CorretorDoLink', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let corretorDoLink: CorretorDoLink

	const criar = async (papel: Papel, ajustar?: (u: Usuario) => void) => {
		const pessoa = Usuario.create({
			id: randomUUID(),
			nome: 'Pessoa',
			email: `p-${randomUUID()}@dwimoveisjp.com.br`,
			papel,
		})
		ajustar?.(pessoa)
		await usuarios.insert(pessoa)
		return pessoa
	}
	const quem = async (input: { codigoCorretor?: string } = {}) =>
		(await corretorDoLink.execute(input, {})).corretorId

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		corretorDoLink = testBed.resolve(CorretorDoLink)
	})
	afterAll(async () => {
		await testBed.destroy()
	})

	it('o código de um corretor ativo dá o corretor', async () => {
		const doLink = await criar(Papel.CORRETOR)
		await criar(Papel.CORRETOR)

		expect(await quem({ codigoCorretor: doLink.codigoCorretor?.value })).toBe(doLink.id.value)
	})

	it('o código chega em minúsculas ou com espaço do link colado', async () => {
		const doLink = await criar(Papel.CORRETOR)
		const codigo = doLink.codigoCorretor?.value as string

		expect(await quem({ codigoCorretor: ` ${codigo.toLowerCase()} ` })).toBe(doLink.id.value)
	})

	it('sem código não há corretor: não sorteia mais ninguém', async () => {
		await criar(Papel.CORRETOR)
		await criar(Papel.CORRETOR)

		expect(await quem()).toBeNull()
	})

	it('código de quem saiu, ou que não existe, também não dá corretor', async () => {
		const saiu = await criar(Papel.CORRETOR, u => u.desativar())
		await criar(Papel.CORRETOR)

		expect(await quem({ codigoCorretor: saiu.codigoCorretor?.value })).toBeNull()
		expect(await quem({ codigoCorretor: 'NAOEXISTE' })).toBeNull()
	})
})
