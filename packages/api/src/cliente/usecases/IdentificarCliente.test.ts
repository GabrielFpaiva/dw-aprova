import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { verificarTokenDeCliente } from '@shared/auth'
import { db, pool } from '@shared/db/drizzle'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarUnidade,
	criarVisita,
	eventosDe,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { sql } from 'drizzle-orm'
import { IdentificarCliente } from './IdentificarCliente'

const CPF_VALIDO = '52998224725'

describe('IdentificarCliente', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let identificarCliente: IdentificarCliente

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		identificarCliente = testBed.resolve(IdentificarCliente)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('cria o cliente quando o CPF é novo', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect((await repository.findById(clienteId))?.cpf.value).toBe(CPF_VALIDO)
	})

	/**
	 * O `clienteId` sozinho não abre a jornada de ninguém — é o token que o app carrega
	 * daqui em diante. Ver `ObterJornada`.
	 */
	it('emite um token que aponta para o cliente identificado', async () => {
		const { clienteId, token } = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect(await verificarTokenDeCliente(token)).toBe(clienteId)
	})

	it('o token vem com a data de expiração, que o app usa para reidentificar', async () => {
		const { expiraEm } = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect(expiraEm.getTime()).toBeGreaterThan(Date.now())
	})

	/** Resposta diferente para CPF conhecido diria de fora quem já é cliente. */
	it('emite token também quando o CPF já existe', async () => {
		const primeiro = await identificarCliente.execute({ cpf: CPF_VALIDO })
		const segundo = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect(await verificarTokenDeCliente(segundo.token)).toBe(primeiro.clienteId)
	})

	it('deixa um evento por identificação, dizendo se o cliente era novo — e sem o CPF', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO })
		await identificarCliente.execute({ cpf: CPF_VALIDO })

		const eventos = await eventosDe('identificar_cliente')
		expect(eventos.map(e => e.dados)).toEqual([
			{ novo: true, corretorId: expect.any(String) },
			{ novo: false },
		])
		expect(eventos.every(e => e.clienteId === clienteId && e.autorTipo === 'CLIENTE')).toBe(true)
		expect(JSON.stringify(eventos)).not.toContain(CPF_VALIDO)
	})

	it('aceita CPF com máscara', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: '529.982.247-25' })

		expect((await repository.findById(clienteId))?.cpf.value).toBe(CPF_VALIDO)
	})

	it('devolve o mesmo cliente quando o CPF já existe', async () => {
		const primeiro = await identificarCliente.execute({ cpf: CPF_VALIDO })
		const segundo = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect(segundo.clienteId).toBe(primeiro.clienteId)
	})

	it('não cria um segundo cliente para o mesmo CPF', async () => {
		await identificarCliente.execute({ cpf: CPF_VALIDO })
		await identificarCliente.execute({ cpf: '529.982.247-25' })

		expect(await repository.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
	})

	/**
	 * O toque duplo na primeira tela: duas chamadas procuram o CPF, as duas não acham, e a
	 * segunda insere depois que a primeira já gravou. Uma corrida de verdade depende do
	 * escalonamento, então aqui a primeira procura é forçada a mentir — é exatamente o que a
	 * chamada perdedora enxerga —, e o que se testa é o caminho de recuperação.
	 */
	it('devolve o cliente que já existe quando o CPF nasce entre a procura e a inserção', async () => {
		const existente = await identificarCliente.execute({ cpf: CPF_VALIDO })

		const original = repository.findByCpf.bind(repository)
		let primeiraProcura = true
		repository.findByCpf = async (cpf, tx) => {
			if (primeiraProcura) {
				primeiraProcura = false
				return null
			}
			return original(cpf, tx)
		}

		try {
			const perdedora = await identificarCliente.execute({ cpf: CPF_VALIDO })

			expect(perdedora.clienteId).toBe(existente.clienteId)
		} finally {
			repository.findByCpf = original
		}

		expect(await repository.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
	})

	it('recusa CPF inválido', async () => {
		const { error } = await tryCatchAsync(() => identificarCliente.execute({ cpf: '11111111111' }))

		expect(error).not.toBeNull()
	})

	it('roda sem sessão, porque acontece antes de existir conta', async () => {
		const { error } = await tryCatchAsync(() => identificarCliente.execute({ cpf: CPF_VALIDO }, {}))

		expect(error).toBeNull()
	})

	/**
	 * A carteira é semeada de verdade: sem dono gravado antes, o teste passaria por comparar
	 * nulo com nulo, e continuaria passando se a regra sumisse.
	 */
	it('não troca o dono de quem já tem carteira', async () => {
		const cliente = Cliente.create({ cpf: CPF_VALIDO, corretorId: CORRETOR_ID })
		await repository.save(cliente)

		const { clienteId } = await identificarCliente.execute({
			cpf: CPF_VALIDO,
			codigoCorretor: 'ABC123',
		})

		expect(clienteId).toBe(cliente.id.value)
		expect((await repository.findById(clienteId))?.corretorId?.value).toBe(CORRETOR_ID)
	})

	/** Spec do Hub sem admin, decisão 5: todo cliente do app tem corretor (fase 2C). */
	describe('o corretor do cliente do app', () => {
		const corretorDe = async (clienteId: string) => (await repository.findById(clienteId))?.corretorId?.value
		/** O código do link é emitido no convite; aqui ele é fixado para o teste saber qual é. */
		const comCodigo = (id: string, codigo: string) =>
			db.execute(sql`update usuario set codigo_corretor = ${codigo} where id = ${id}`)

		it('cliente novo pelo link vai ao corretor do link', async () => {
			await comCodigo(OUTRO_CORRETOR, 'ABC234')

			const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO, codigoCorretor: 'ABC234' })

			expect(await corretorDe(clienteId)).toBe(OUTRO_CORRETOR)
		})

		it('cliente novo sem link vai a quem tem menos clientes em atendimento', async () => {
			await criarLead({ clienteId: (await criarCliente({ corretorId: CORRETOR_ID })).id })

			const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO })

			expect(await corretorDe(clienteId)).toBe(OUTRO_CORRETOR)
		})

		it('cliente antigo sem corretor ganha um na próxima vez que abre o app', async () => {
			const antigo = Cliente.create({ cpf: CPF_VALIDO })
			await repository.save(antigo)

			await identificarCliente.execute({ cpf: CPF_VALIDO })

			expect([CORRETOR_ID, OUTRO_CORRETOR]).toContain((await corretorDe(antigo.id.value)) as string)
		})

		/**
		 * O interesse e a visita copiam o corretor do cliente ao nascer: sem corretor, nasceram sem dono.
		 * Vão junto com o cliente, ou o corretor novo não os vê nem os avança (review da #83).
		 */
		it('o cliente antigo leva o interesse vivo e a visita agendada sem dono; o encerrado fica', async () => {
			const antigo = await criarCliente({ cpf: CPF_VALIDO })
			const empreendimentoId = (await criarEmpreendimento()).id
			const unidade = async () => (await criarUnidade(empreendimentoId)).id
			const vivo = await criarInteresse({ clienteId: antigo.id, unidadeId: await unidade() })
			const encerrado = await criarInteresse({
				clienteId: antigo.id,
				unidadeId: await unidade(),
				estado: 'NAO_SELECIONADO',
			})
			const agendada = await criarVisita({
				interesseId: vivo.id,
				clienteId: antigo.id,
				unidadeId: vivo.unidadeId,
				inicioEm: new Date(Date.now() + 24 * 60 * 60 * 1000),
			})

			await identificarCliente.execute({ cpf: CPF_VALIDO })

			const corretor = await corretorDe(antigo.id)
			const donoDe = async (tabela: 'interesse' | 'visita', id: string) =>
				(
					await db.execute<{ corretor_id: string | null }>(
						sql`select corretor_id from ${sql.identifier(tabela)} where id = ${id}`,
					)
				).rows[0]?.corretor_id
			expect(corretor).toBeDefined()
			expect(await donoDe('interesse', vivo.id)).toBe(corretor)
			expect(await donoDe('visita', agendada.id)).toBe(corretor)
			expect(await donoDe('interesse', encerrado.id)).toBeNull()
		})

		it('cliente com corretor não muda de corretor, nem pelo link de outro', async () => {
			await comCodigo(OUTRO_CORRETOR, 'ABC234')
			const cliente = Cliente.create({ cpf: CPF_VALIDO, corretorId: CORRETOR_ID })
			await repository.save(cliente)

			await identificarCliente.execute({ cpf: CPF_VALIDO, codigoCorretor: 'ABC234' })

			expect(await corretorDe(cliente.id.value)).toBe(CORRETOR_ID)
		})

		/** A porta do app não depende de a equipe estar montada (plano da 2C, decisão 5). */
		it('sem nenhum corretor ativo, o cliente entra sem corretor', async () => {
			await db.execute(sql`update usuario set ativo = false`)

			const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO })

			expect(await corretorDe(clienteId)).toBeUndefined()
		})

		/** O código só tem maiúsculas; o link digitado ou colado pode chegar em minúsculas. */
		it('o código do link vale em minúsculas', async () => {
			await comCodigo(OUTRO_CORRETOR, 'ABC234')
			// Com carga, a distribuição nunca o escolheria: só o código leva a ele.
			await criarLead({ clienteId: (await criarCliente({ corretorId: OUTRO_CORRETOR })).id })

			const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO, codigoCorretor: ' abc234 ' })

			expect(await corretorDe(clienteId)).toBe(OUTRO_CORRETOR)
		})

		it('a atribuição não sobrescreve um corretor gravado entre a leitura e ela', async () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO, corretorId: CORRETOR_ID })
			await repository.save(cliente)

			const atribuiu = await db.transaction(tx =>
				repository.atribuirCorretorSeVazio(cliente.id.value, OUTRO_CORRETOR, tx),
			)

			expect(atribuiu).toBe(false)
			expect(await corretorDe(cliente.id.value)).toBe(CORRETOR_ID)
		})

		/**
		 * Review da #80: o corretor escolhido sai enquanto o app abre. Sem travar e reconferir, o
		 * trigger da 0038 recusaria a gravação e a primeira tela do app responderia 500.
		 */
		it('o corretor escolhido saindo ao mesmo tempo: o cliente vai para o próximo, sem erro', async () => {
			await criarLead({ clienteId: (await criarCliente({ corretorId: CORRETOR_ID })).id })
			const saida = await pool.connect()
			try {
				await saida.query('begin')
				await saida.query('select id from usuario where id = $1 for update', [OUTRO_CORRETOR])
				await saida.query('update usuario set ativo = false where id = $1', [OUTRO_CORRETOR])

				const abertura = identificarCliente.execute({ cpf: CPF_VALIDO })
				await new Promise(resolve => setTimeout(resolve, 300))
				await saida.query('commit')
				const { clienteId } = await abertura

				expect(await corretorDe(clienteId)).toBe(CORRETOR_ID)
			} finally {
				saida.release()
			}
		})
	})
})
