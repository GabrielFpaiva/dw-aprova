import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { cliente, usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { CadastrarCliente } from './CadastrarCliente'

const CPF_VALIDO = '52998224725'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

const pedido = (extra: Record<string, unknown> = {}) => ({
	nome: 'Thiago Souza',
	cpf: '529.982.247-25',
	telefone: '(83) 99876-5432',
	email: 'Thiago@Exemplo.com',
	corretorId: CORRETOR_ID,
	...extra,
})

describe('CadastrarCliente', () => {
	let bed: TestBed
	let usecase: CadastrarCliente
	let clientes: ClienteRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(CadastrarCliente)
		clientes = bed.resolve(ClienteRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('o administrador cadastra o cliente com os cinco campos, já normalizados', async () => {
		const { clienteId } = await usecase.execute(pedido(), admin)

		const salvo = await clientes.findById(clienteId)
		expect(salvo?.cpf.value).toBe(CPF_VALIDO)
		expect(salvo?.nome).toBe('Thiago Souza')
		expect(salvo?.telefone).toBe('83998765432')
		expect(salvo?.email).toBe('thiago@exemplo.com')
		expect(salvo?.corretorId?.value).toBe(CORRETOR_ID)
		expect(salvo?.origem).toBe('HUB')
	})

	/** O A14 diz "Todos os campos são obrigatórios". */
	it('telefone e e-mail são obrigatórios', async () => {
		for (const faltando of [{ telefone: undefined }, { email: undefined }]) {
			const { error } = await tryCatchAsync(() => usecase.execute(pedido(faltando), admin))
			expect(error).toBeTruthy()
		}
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('CPF já cadastrado é recusado, e o cliente existente não muda', async () => {
		const { clienteId } = await usecase.execute(pedido(), admin)

		const { error } = await tryCatchAsync(() =>
			usecase.execute(pedido({ nome: 'Outro Nome', corretorId: OUTRO_CORRETOR }), admin),
		)

		expect((error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		const [linha] = await db.select().from(cliente).where(eq(cliente.id, clienteId))
		expect(linha?.nome).toBe('Thiago Souza')
		expect(linha?.corretorId).toBe(CORRETOR_ID)
	})

	it('dois cadastros simultâneos do mesmo CPF: um entra, o outro recebe CPF já cadastrado', async () => {
		const resultados = await Promise.allSettled([
			usecase.execute(pedido(), admin),
			usecase.execute(pedido({ nome: 'Concorrente' }), admin),
		])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const recusa = resultados.find(r => r.status === 'rejected') as PromiseRejectedResult
		expect((recusa.reason as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		expect(await db.select().from(cliente)).toHaveLength(1)
	})

	it('CPF inválido é erro de entrada', async () => {
		const { error } = await tryCatchAsync(() => usecase.execute(pedido({ cpf: '111.111.111-11' }), admin))
		expect(error).toBeTruthy()
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('nome em branco e telefone curto são erro de entrada', async () => {
		for (const errado of [{ nome: '   ' }, { telefone: '9999' }, { email: 'sem-arroba' }]) {
			const { error } = await tryCatchAsync(() => usecase.execute(pedido(errado), admin))
			expect(error).toBeTruthy()
		}
	})

	describe('corretor responsável', () => {
		it('precisa ser um corretor ativo', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, OUTRO_CORRETOR))

			for (const corretorId of [OUTRO_CORRETOR, CORRESPONDENTE_ID, crypto.randomUUID()]) {
				const { error } = await tryCatchAsync(() => usecase.execute(pedido({ corretorId }), admin))
				expect((error as BaseError).code).toBe('CORRETOR_INVALIDO')
			}
		})

		it('o corretor cadastra na própria carteira, mesmo sem mandar o campo', async () => {
			const { clienteId } = await usecase.execute(pedido({ corretorId: undefined }), corretor)
			expect((await clientes.findById(clienteId))?.corretorId?.value).toBe(CORRETOR_ID)
		})

		it('o corretor não cadastra na carteira de outro', async () => {
			const { error } = await tryCatchAsync(() =>
				usecase.execute(pedido({ corretorId: OUTRO_CORRETOR }), corretor),
			)
			expect((error as BaseError).code).toBe('CORRETOR_DE_OUTRA_CARTEIRA')
		})

		it('o administrador precisa escolher o corretor', async () => {
			const { error } = await tryCatchAsync(() => usecase.execute(pedido({ corretorId: undefined }), admin))
			expect((error as BaseError).code).toBe('CORRETOR_INVALIDO')
		})
	})

	it('correspondente não cadastra cliente', async () => {
		const { error } = await tryCatchAsync(() => usecase.execute(pedido(), correspondente))
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('audita o cadastro, sem o CPF, e não devolve token do app', async () => {
		const saida = await usecase.execute(pedido(), admin)

		expect(Object.keys(saida)).toEqual(['clienteId'])
		const [evento] = await eventosDe('cadastrar_cliente')
		expect(evento?.clienteId).toBe(saida.clienteId)
		expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID })
		expect(evento?.autorId).toBe(ADMIN_ID)
	})
})
