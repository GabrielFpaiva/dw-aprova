import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import type { Transaction } from '@shared/types/UnitOfWork'
import {
	DADOS_DE_CORRETOR,
	dadosDeCorretor,
	PAGINA_INTEIRA,
	semearContaDeAcesso,
	TABELAS,
	TestBed,
	type TestMode,
} from '@test/support'

const criar = async (papel: Papel, sufixo: string): Promise<Usuario> => {
	const id = randomUUID()
	await semearContaDeAcesso(id)
	return Usuario.create({ id, nome: `Pessoa ${sufixo}`, email: `${sufixo}@dwimoveisjp.com.br`, papel })
}

/** O mock não tem transação de verdade; passar `undefined` é o que ele espera. */
function comTransacao<T>(modo: TestMode, fn: (tx: Transaction) => Promise<T>): Promise<T> {
	if (modo === 'mock') return fn(undefined as unknown as Transaction)
	return db.transaction(fn)
}

/** Mesma bateria nos dois modos: o mock só serve se responder como o banco responde. */
for (const modo of ['mock', 'integration'] as TestMode[]) {
	describe(`UsuarioRepository (${modo})`, () => {
		let testBed: TestBed
		let usuarios: UsuarioRepository

		beforeEach(async () => {
			testBed = await TestBed.create(modo, { registries: [INSTANCE_REGISTRY], tables: TABELAS })
			await testBed.reset()
			usuarios = testBed.resolve(UsuarioRepository)
		})

		afterAll(async () => {
			await testBed.destroy()
		})

		it('guarda e devolve pelo id', async () => {
			const corretor = await criar(Papel.CORRETOR, 'a')
			await usuarios.insert(corretor)

			const lido = await usuarios.findById(corretor.id.value)

			expect(lido?.email).toBe(corretor.email)
			expect(lido?.papel).toBe(Papel.CORRETOR)
			expect(lido?.codigoCorretor?.value).toBe(corretor.codigoCorretor?.value)
		})

		it('guarda e devolve o CRECI, o WhatsApp e o CPF do corretor', async () => {
			const id = randomUUID()
			await semearContaDeAcesso(id)
			const corretor = Usuario.create({
				id,
				nome: 'Pessoa z',
				email: 'z@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				dadosDoCorretor: dadosDeCorretor(),
			})
			await usuarios.insert(corretor)

			expect((await usuarios.findById(id))?.dadosDoCorretor?.value).toEqual(DADOS_DE_CORRETOR)
			expect((await usuarios.findMany(PAGINA_INTEIRA))[0]?.dadosDoCorretor?.value).toEqual(DADOS_DE_CORRETOR)
		})

		it('devolve null para quem não existe', async () => {
			expect(await usuarios.findById(randomUUID())).toBeNull()
		})

		it('acha pelo e-mail', async () => {
			const corretor = await criar(Papel.CORRETOR, 'b')
			await usuarios.insert(corretor)

			expect((await usuarios.findByEmail(corretor.email))?.id.value).toBe(corretor.id.value)
		})

		it('acha pelo código do corretor, que é como o link do lead chega', async () => {
			const corretor = await criar(Papel.CORRETOR, 'c')
			await usuarios.insert(corretor)

			const codigo = corretor.codigoCorretor?.value ?? ''
			expect((await usuarios.findByCodigoCorretor(codigo))?.id.value).toBe(corretor.id.value)
		})

		it('salva a mudança de estado', async () => {
			const correspondente = await criar(Papel.CORRESPONDENTE, 'd')
			await usuarios.insert(correspondente)

			correspondente.definirDisponibilidade(false)
			correspondente.desativar()
			await usuarios.save(correspondente)

			const lido = await usuarios.findById(correspondente.id.value)
			expect(lido?.disponivel).toBe(false)
			expect(lido?.ativo).toBe(false)
		})

		it('lista a equipe', async () => {
			await usuarios.insert(await criar(Papel.CORRETOR, 'e'))
			await usuarios.insert(await criar(Papel.GERENTE, 'f'))

			expect(await usuarios.findMany(PAGINA_INTEIRA)).toHaveLength(2)
		})

		it('só o correspondente ativo e disponível entra no rodízio', async () => {
			const disponivel = await criar(Papel.CORRESPONDENTE, 'g')
			const indisponivel = await criar(Papel.CORRESPONDENTE, 'h')
			const inativo = await criar(Papel.CORRESPONDENTE, 'i')
			const corretor = await criar(Papel.CORRETOR, 'j')

			indisponivel.definirDisponibilidade(false)
			inativo.desativar()

			for (const pessoa of [disponivel, indisponivel, inativo, corretor]) {
				await usuarios.insert(pessoa)
			}

			const rodizio = await usuarios.findCorrespondentesDisponiveis()

			expect(rodizio.map(p => p.id.value)).toEqual([disponivel.id.value])
		})

		it('trava e conta os Gerentes ativos', async () => {
			const admin = await criar(Papel.GERENTE, 'k')
			const outro = await criar(Papel.GERENTE, 'l')
			outro.desativar()
			await usuarios.insert(admin)
			await usuarios.insert(outro)

			const travados = await comTransacao(modo, tx => usuarios.travarGerentesAtivos(tx))

			expect(travados).toEqual([admin.id.value])
		})

		/** Task 48: a B09 diz se o anexo avisa algum Gerente; a mesma régua, sem lock. */
		it('lê os Gerentes ativos sem transação', async () => {
			const admin = await criar(Papel.GERENTE, 'o')
			const outro = await criar(Papel.GERENTE, 'p')
			outro.desativar()
			await usuarios.insert(admin)
			await usuarios.insert(outro)
			await usuarios.insert(await criar(Papel.CORRESPONDENTE, 'q'))

			expect(await usuarios.gerentesAtivos()).toEqual([admin.id.value])
		})

		/** "aprovado por <UUID>" na B09 (anexo B, item 6): a tela precisa do nome de quem decidiu. */
		it('devolve o nome de cada id pedido, e ignora quem não existe', async () => {
			const correspondente = await criar(Papel.CORRESPONDENTE, 'm')
			const corretor = await criar(Papel.CORRETOR, 'n')
			await usuarios.insert(correspondente)
			await usuarios.insert(corretor)

			const nomes = await usuarios.nomesPorId([
				correspondente.id.value,
				randomUUID(),
				correspondente.id.value,
			])

			expect(nomes).toEqual(new Map([[correspondente.id.value, 'Pessoa m']]))
			expect(await usuarios.nomesPorId([])).toEqual(new Map())
		})
	})
}
