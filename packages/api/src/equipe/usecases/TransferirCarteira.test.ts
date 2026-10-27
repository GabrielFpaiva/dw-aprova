import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { CarteiraDoCorretor, type MockCarteiraDoCorretor, UsuarioRepository } from '@equipe/repositories'
import { TransferirCarteira } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, TABELAS, TestBed, truncar } from '@test/support'

const GERENTE = randomUUID()
const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: GERENTE, email: 'gerente@dwimoveisjp.com.br', papel },
})

/** Spec do Hub sem admin: quando um corretor sai, o Gerente passa a carteira inteira a outro. */
describe('TransferirCarteira', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let carteira: MockCarteiraDoCorretor
	let transferir: TransferirCarteira

	const criar = async (papel: Papel, sufixo: string, ajustar?: (u: Usuario) => void) => {
		const pessoa = Usuario.create({
			id: randomUUID(),
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}-${randomUUID()}@dwimoveisjp.com.br`,
			papel,
		})
		ajustar?.(pessoa)
		await usuarios.insert(pessoa)
		return pessoa
	}
	const erro = async (fn: () => Promise<unknown>) => ((await tryCatchAsync(fn)).error as BaseError).code

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		carteira = testBed.resolve(CarteiraDoCorretor) as MockCarteiraDoCorretor
		transferir = testBed.resolve(TransferirCarteira)
	})
	afterAll(async () => {
		await testBed.destroy()
	})

	it('o Gerente passa a carteira a outro corretor, e fica registrado de quem para quem', async () => {
		const origem = await criar(Papel.CORRETOR, 'origem')
		const destino = await criar(Papel.CORRETOR, 'destino')
		carteira.definir(origem.id.value, 3)

		const saida = await transferir.execute(
			{ id: origem.id.value, destinoId: destino.id.value },
			como(Papel.GERENTE),
		)

		expect(saida.movidos.clientes).toBe(3)
		expect(await carteira.tamanho(origem.id.value)).toBe(0)
		expect(await carteira.tamanho(destino.id.value)).toBe(3)
		expect((await eventosDe('transferir_carteira'))[0]).toMatchObject({
			entidadeId: origem.id.value,
			autorId: GERENTE,
			dados: {
				destinoId: destino.id.value,
				origemNome: 'Pessoa origem',
				destinoNome: 'Pessoa destino',
				clientes: 3,
			},
		})
	})

	/**
	 * Spec da 26 (review da #256): a carteira vazia (a linha velha, ou outro Gerente que já passou) respondia
	 * 200 com tudo zero, e a tela dizia "carteira passada". Agora recusa, conferido depois da trava, sem auditar.
	 */
	it('a carteira vazia é CARTEIRA_VAZIA, sem evento na trilha', async () => {
		const origem = await criar(Papel.CORRETOR, 'origem')
		const destino = await criar(Papel.CORRETOR, 'destino')

		expect(
			await erro(() =>
				transferir.execute({ id: origem.id.value, destinoId: destino.id.value }, como(Papel.GERENTE)),
			),
		).toBe('CARTEIRA_VAZIA')
		expect(await eventosDe('transferir_carteira')).toHaveLength(0)
	})

	/** É assim que se destrava a carteira de quem saiu antes desta fase. */
	it('a origem pode estar inativa', async () => {
		const origem = await criar(Papel.CORRETOR, 'saiu', u => u.desativar())
		const destino = await criar(Papel.CORRETOR, 'destino')
		carteira.definir(origem.id.value, 1)

		await transferir.execute({ id: origem.id.value, destinoId: destino.id.value }, como(Papel.GERENTE))

		expect(await carteira.tamanho(destino.id.value)).toBe(1)
	})

	it('o destino precisa ser outro corretor, ativo', async () => {
		const origem = await criar(Papel.CORRETOR, 'origem')
		const inativo = await criar(Papel.CORRETOR, 'inativo', u => u.desativar())
		const correspondente = await criar(Papel.CORRESPONDENTE, 'correspondente')
		carteira.definir(origem.id.value, 2)

		for (const destinoId of [inativo.id.value, correspondente.id.value, origem.id.value]) {
			expect(
				await erro(() => transferir.execute({ id: origem.id.value, destinoId }, como(Papel.GERENTE))),
			).toBe('DESTINO_INVALIDO')
		}
		expect(await carteira.tamanho(origem.id.value)).toBe(2)
	})

	/** Task 118, C-10: a gerente que carrega carteira a passa como o corretor; o destino segue só corretor. */
	it('a gerente com carteira a passa a corretor ativo, e gerente não recebe', async () => {
		const origem = await criar(Papel.GERENTE, 'gerente-origem')
		const destino = await criar(Papel.CORRETOR, 'destino')
		const outraGerente = await criar(Papel.GERENTE, 'outra-gerente')
		carteira.definir(origem.id.value, 2)

		expect(
			await erro(() =>
				transferir.execute({ id: origem.id.value, destinoId: outraGerente.id.value }, como(Papel.GERENTE)),
			),
		).toBe('DESTINO_INVALIDO')
		expect(await carteira.tamanho(origem.id.value)).toBe(2)

		const saida = await transferir.execute(
			{ id: origem.id.value, destinoId: destino.id.value },
			como(Papel.GERENTE),
		)

		expect(saida.movidos.clientes).toBe(2)
		expect(await carteira.tamanho(origem.id.value)).toBe(0)
		expect(await carteira.tamanho(destino.id.value)).toBe(2)
	})

	it('a origem precisa ser corretor', async () => {
		const correspondente = await criar(Papel.CORRESPONDENTE, 'correspondente')
		const destino = await criar(Papel.CORRETOR, 'destino')

		expect(
			await erro(() =>
				transferir.execute({ id: correspondente.id.value, destinoId: destino.id.value }, como(Papel.GERENTE)),
			),
		).toBe('ORIGEM_INVALIDA')
	})

	it('só o Gerente transfere', async () => {
		const origem = await criar(Papel.CORRETOR, 'origem')
		const destino = await criar(Papel.CORRETOR, 'destino')

		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			expect(
				await erro(() =>
					transferir.execute({ id: origem.id.value, destinoId: destino.id.value }, como(papel)),
				),
			).toBe('NAO_AUTORIZADO')
		}
	})
})
