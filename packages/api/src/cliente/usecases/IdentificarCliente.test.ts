import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { verificarTokenDeCliente } from '@shared/auth'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, eventosDe, PAGINA_INTEIRA, semearCorretores, TABELAS, TestBed } from '@test/support'
import { IdentificarCliente } from './IdentificarCliente'

const CPF_VALIDO = '52998224725'

describe('IdentificarCliente', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let identificarCliente: IdentificarCliente

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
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
		expect(eventos.map(e => e.dados)).toEqual([{ novo: true }, { novo: false }])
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
})
