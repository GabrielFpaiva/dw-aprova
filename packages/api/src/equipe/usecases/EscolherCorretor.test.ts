import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { CarteiraDoCorretor, type MockCarteiraDoCorretor, UsuarioRepository } from '@equipe/repositories'
import { EscolherCorretor } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import { TABELAS, TestBed } from '@test/support'

/** Spec do Hub sem admin, decisão 5: todo cliente do app tem corretor (fase 2C). */
describe('EscolherCorretor', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let carteira: MockCarteiraDoCorretor
	let escolher: EscolherCorretor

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
		(await escolher.execute(input, {})).corretorId

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		carteira = testBed.resolve(CarteiraDoCorretor) as MockCarteiraDoCorretor
		escolher = testBed.resolve(EscolherCorretor)
	})
	afterAll(async () => {
		await testBed.destroy()
	})

	it('o código do link vence a carga, se for de um corretor ativo', async () => {
		const doLink = await criar(Papel.CORRETOR)
		await criar(Papel.CORRETOR)
		carteira.definir(doLink.id.value, 50)

		expect(await quem({ codigoCorretor: doLink.codigoCorretor?.value })).toBe(doLink.id.value)
	})

	it('código de quem saiu, ou que não existe, cai na distribuição', async () => {
		const saiu = await criar(Papel.CORRETOR, u => u.desativar())
		const ativo = await criar(Papel.CORRETOR)

		expect(await quem({ codigoCorretor: saiu.codigoCorretor?.value })).toBe(ativo.id.value)
		expect(await quem({ codigoCorretor: 'NAOEXISTE' })).toBe(ativo.id.value)
	})

	it('sem código, vai para quem tem menos clientes em atendimento', async () => {
		const cheio = await criar(Papel.CORRETOR)
		const leve = await criar(Papel.CORRETOR)
		carteira.definir(cheio.id.value, 5)
		carteira.definir(leve.id.value, 1)

		expect(await quem()).toBe(leve.id.value)
	})

	it('só corretor ativo entra: nem inativo, nem outro papel', async () => {
		const inativo = await criar(Papel.CORRETOR, u => u.desativar())
		await criar(Papel.CORRESPONDENTE)
		const ativo = await criar(Papel.CORRETOR)
		carteira.definir(ativo.id.value, 99)

		expect(await quem()).toBe(ativo.id.value)
		expect(await quem()).not.toBe(inativo.id.value)
	})

	/** Com todo mundo em zero, "o primeiro da lista" receberia todos os clientes. */
	it('empate é sorteado entre os empatados', async () => {
		const a = await criar(Papel.CORRETOR)
		const b = await criar(Papel.CORRETOR)
		const vistos = new Set<string | null>()
		for (let i = 0; i < 40; i++) vistos.add(await quem())

		expect([...vistos].sort()).toEqual([a.id.value, b.id.value].sort())
	})

	/** A porta do app não depende de a equipe estar montada (decisão 5 do plano). */
	it('sem nenhum corretor ativo, devolve nenhum', async () => {
		await criar(Papel.CORRESPONDENTE)

		expect(await quem()).toBeNull()
	})
})
