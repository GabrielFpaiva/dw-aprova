import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { ResultadoConsulta } from '@credito/enums'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { Papel } from '@shared/auth/Papel'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { cliente, consultaSerasa, jornada, lead, usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	BUREAU_MOCK_REGISTRY,
	BUREAU_NAO_CONFIGURADO_REGISTRY,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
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
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

const pedido = (extra: Record<string, unknown> = {}) => ({
	nome: 'Thiago Souza',
	cpf: '529.982.247-25',
	telefone: '(83) 99876-5432',
	email: 'Thiago@Exemplo.com',
	corretorId: CORRETOR_ID,
	consentimento: true,
	...extra,
})

describe('CadastrarCliente', () => {
	let bed: TestBed
	let usecase: CadastrarCliente
	let clientes: ClienteRepository
	let jornadas: JornadaRepository
	let bureau: MockConsultaCreditoProvider

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				EQUIPE_REGISTRY,
				JORNADA_REGISTRY,
				LEAD_REGISTRY,
				CREDITO_REGISTRY,
				BUREAU_MOCK_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = bed.resolve(CadastrarCliente)
		clientes = bed.resolve(ClienteRepository)
		jornadas = bed.resolve(JornadaRepository)
		bureau = bed.resolve(ConsultaCreditoProvider)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bureau.cenario = 'LIBERA'
		bureau.consultados.length = 0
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
		// O administrador alcança todos: a recusa leva o id, e a A14.1 abre o cliente.
		expect((error as BaseError).publicDetails).toEqual({ clienteId })
		const [linha] = await db.select().from(cliente).where(eq(cliente.id, clienteId))
		expect(linha?.nome).toBe('Thiago Souza')
		expect(linha?.corretorId).toBe(CORRETOR_ID)
	})

	it('dois cadastros simultâneos do mesmo CPF: um entra, o outro recebe CPF já cadastrado com o id de quem entrou', async () => {
		const resultados = await Promise.allSettled([
			usecase.execute(pedido(), admin),
			usecase.execute(pedido({ nome: 'Concorrente' }), admin),
		])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const entrou = resultados.find(r => r.status === 'fulfilled') as PromiseFulfilledResult<{
			clienteId: string
		}>
		const recusa = resultados.find(r => r.status === 'rejected') as PromiseRejectedResult
		expect((recusa.reason as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		expect((recusa.reason as BaseError).publicDetails).toEqual({ clienteId: entrou.value.clienteId })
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

	/**
	 * A14.1 com alcance (fase 1C da spec `2026-09-23-hub-sem-admin-design.md`): o CPF da carteira de
	 * quem cadastra devolve o id; o de outra carteira não devolve dado nenhum.
	 */
	describe('CPF já cadastrado, com o alcance de quem cadastra', () => {
		it('na carteira do corretor: a recusa leva o id do cliente', async () => {
			const { clienteId } = await usecase.execute(pedido({ corretorId: undefined }), corretor)

			const { error } = await tryCatchAsync(() =>
				usecase.execute(pedido({ corretorId: undefined, nome: 'De novo' }), corretor),
			)

			expect((error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
			expect((error as BaseError).publicDetails).toEqual({ clienteId })
		})

		it('na carteira de outro corretor: CLIENTE_FORA_DA_CARTEIRA, sem dado nenhum', async () => {
			const { clienteId } = await usecase.execute(pedido({ corretorId: undefined }), corretor)

			const { error } = await tryCatchAsync(() =>
				usecase.execute(pedido({ corretorId: undefined, nome: 'Outro Nome' }), outroCorretor),
			)

			expect((error as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
			expect((error as BaseError).publicDetails).toBeUndefined()
			expect((error as BaseError).details).toBeUndefined()
			const [linha] = await db.select().from(cliente).where(eq(cliente.id, clienteId))
			expect(linha?.nome).toBe('Thiago Souza')
			expect(linha?.corretorId).toBe(CORRETOR_ID)
		})

		/** Quem entrou pelo app sem código de corretor não está na carteira de ninguém. */
		it('cliente ainda sem corretor também está fora da carteira', async () => {
			await criarCliente({ cpf: CPF_VALIDO, corretorId: null })

			const { error } = await tryCatchAsync(() =>
				usecase.execute(pedido({ corretorId: undefined }), corretor),
			)

			expect((error as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
			expect((error as BaseError).publicDetails).toBeUndefined()
		})

		it('fora da carteira é recusado antes de ir ao bureau', async () => {
			await usecase.execute(pedido({ corretorId: undefined }), corretor)
			await tryCatchAsync(() => usecase.execute(pedido({ corretorId: undefined }), outroCorretor))

			expect(bureau.consultados).toHaveLength(1)
		})

		/**
		 * A corrida entre dois corretores, no banco (review interna da 1C): quem perde recebe
		 * `CLIENTE_FORA_DA_CARTEIRA`, sem dado nenhum. É o ramo do `insertOrFind`: a barreira no
		 * `findByCpf` faz os dois passarem por ele antes de qualquer um gravar — sem ela, o segundo
		 * poderia só esbarrar no `findByCpf` do começo, e o teste não provaria a corrida.
		 */
		it('dois corretores com o mesmo CPF ao mesmo tempo: quem perde não recebe dado nenhum', async () => {
			const findByCpf = clientes.findByCpf.bind(clientes)
			let chegaram = 0
			let liberar = () => {}
			const osDois = new Promise<void>(resolver => {
				liberar = resolver
			})
			// Guarda para o teste não travar se só um chegar: aí ele falha no `chegaram`, não no timeout.
			const guarda = setTimeout(liberar, 5000)
			clientes.findByCpf = async (...args: Parameters<typeof findByCpf>) => {
				const achado = await findByCpf(...args)
				chegaram += 1
				if (chegaram >= 2) liberar()
				await osDois
				return achado
			}

			try {
				const resultados = await Promise.allSettled([
					usecase.execute(pedido({ corretorId: undefined }), corretor),
					usecase.execute(pedido({ corretorId: undefined, nome: 'Outro Nome' }), outroCorretor),
				])

				expect(chegaram).toBeGreaterThanOrEqual(2)
				expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
				const recusa = resultados.find(r => r.status === 'rejected') as PromiseRejectedResult
				expect((recusa.reason as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
				expect((recusa.reason as BaseError).publicDetails).toBeUndefined()
				expect((recusa.reason as BaseError).details).toBeUndefined()
				expect(await db.select().from(cliente)).toHaveLength(1)
			} finally {
				clearTimeout(guarda)
				clientes.findByCpf = findByCpf
			}
		})
	})

	it('correspondente não cadastra cliente', async () => {
		const { error } = await tryCatchAsync(() => usecase.execute(pedido(), correspondente))
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('audita o cadastro, sem o CPF, e não devolve token do app', async () => {
		const saida = await usecase.execute(pedido(), admin)

		expect(Object.keys(saida).sort()).toEqual(['clienteId', 'leadId', 'resultado'])
		const [evento] = await eventosDe('cadastrar_cliente')
		expect(evento?.clienteId).toBe(saida.clienteId)
		expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID, consentimento: true })
		expect(evento?.autorId).toBe(ADMIN_ID)
	})

	describe('consulta de crédito', () => {
		it('liberado: jornada em PODE_CONTINUAR, sem lead', async () => {
			const saida = await usecase.execute(pedido(), corretor)

			expect(saida).toMatchObject({ resultado: 'LIBERADO', leadId: null })
			expect((await jornadas.findByClienteId(saida.clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('bloqueado: cliente criado, jornada travada e lead aberto na carteira do corretor', async () => {
			bureau.cenario = 'BLOQUEIA'
			const saida = await usecase.execute(pedido(), corretor)

			expect(saida.resultado).toBe(ResultadoConsulta.BLOQUEADO)
			const [aberto] = await db.select().from(lead).where(eq(lead.clienteId, saida.clienteId))
			expect(saida.leadId).toBe(aberto?.id ?? '')
			expect((await clientes.findById(saida.clienteId))?.corretorId?.value).toBe(CORRETOR_ID)
		})

		it('sem resposta: cliente criado em CPF_INFORMADO, e a consulta fica FALHOU para a rotina', async () => {
			bureau.cenario = 'FALHA'
			const saida = await usecase.execute(pedido(), corretor)

			expect(saida).toMatchObject({ resultado: 'FALHOU', leadId: null })
			expect((await jornadas.findByClienteId(saida.clienteId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
			const [consulta] = await db.select().from(consultaSerasa)
			expect(consulta).toMatchObject({ resultado: 'FALHOU', autorId: CORRETOR_ID, consentimento: true })
		})

		it('CPF já cadastrado é recusado antes de ir ao bureau', async () => {
			await usecase.execute(pedido(), corretor)
			await usecase.execute(pedido({ nome: 'De novo' }), corretor).catch(() => {})

			expect(bureau.consultados).toHaveLength(1)
		})

		it('sem consentimento não consulta nem cadastra', async () => {
			const semCampo = await tryCatchAsync(() =>
				usecase.execute(pedido({ consentimento: undefined }), corretor),
			)
			expect((semCampo.error as BaseError).code).toBe('CONSENTIMENTO_OBRIGATORIO')
			const falso = await tryCatchAsync(() => usecase.execute(pedido({ consentimento: false }), corretor))
			expect(falso.error).toBeTruthy()
			expect(bureau.consultados).toHaveLength(0)
			expect(await db.select().from(cliente)).toHaveLength(0)
		})

		it('corretor inválido é recusado antes de ir ao bureau', async () => {
			await tryCatchAsync(() => usecase.execute(pedido({ corretorId: CORRESPONDENTE_ID }), admin))
			expect(bureau.consultados).toHaveLength(0)
		})
	})
})

/**
 * Produção sem a credencial do Serasa (decisão A do produto): o cadastro de antes da consulta.
 * TestBed próprio, fora do `describe` de cima, para não herdar o `beforeEach` do bureau de mentira.
 */
describe('CadastrarCliente sem bureau configurado', () => {
	let bed: TestBed
	let usecase: CadastrarCliente
	let clientes: ClienteRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				EQUIPE_REGISTRY,
				JORNADA_REGISTRY,
				LEAD_REGISTRY,
				CREDITO_REGISTRY,
				BUREAU_NAO_CONFIGURADO_REGISTRY,
			],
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

	it('cadastra o cliente do Hub sem jornada e sem consulta, e registra o consentimento', async () => {
		const saida = await usecase.execute(pedido(), corretor)

		expect(saida).toEqual({ clienteId: saida.clienteId, resultado: null, leadId: null })
		const salvo = await clientes.findById(saida.clienteId)
		expect(salvo?.origem).toBe('HUB')
		expect(salvo?.corretorId?.value).toBe(CORRETOR_ID)
		expect(await db.select().from(jornada)).toHaveLength(0)
		expect(await db.select().from(consultaSerasa)).toHaveLength(0)
		const [evento] = await eventosDe('cadastrar_cliente')
		expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID, consentimento: true })
	})

	it('sem consentimento cadastra do mesmo jeito, e a auditoria registra que não veio', async () => {
		const saida = await usecase.execute(pedido({ consentimento: undefined }), corretor)

		expect(saida.resultado).toBeNull()
		const [evento] = await eventosDe('cadastrar_cliente')
		expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID, consentimento: false })
	})

	it('valida como no modo com bureau: corretor e CPF repetido', async () => {
		const corretorInvalido = await tryCatchAsync(() =>
			usecase.execute(pedido({ corretorId: CORRESPONDENTE_ID }), admin),
		)
		expect((corretorInvalido.error as BaseError).code).toBe('CORRETOR_INVALIDO')

		await usecase.execute(pedido(), corretor)
		const repetido = await tryCatchAsync(() => usecase.execute(pedido({ nome: 'De novo' }), corretor))
		expect((repetido.error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		expect(await db.select().from(cliente)).toHaveLength(1)
	})

	it('o CPF repetido tem o mesmo alcance: o da carteira leva o id, o de outra não leva nada', async () => {
		const { clienteId } = await usecase.execute(pedido(), corretor)

		const daCarteira = await tryCatchAsync(() => usecase.execute(pedido({ nome: 'De novo' }), corretor))
		expect((daCarteira.error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		expect((daCarteira.error as BaseError).publicDetails).toEqual({ clienteId })

		const deOutra = await tryCatchAsync(() =>
			usecase.execute(pedido({ corretorId: undefined }), outroCorretor),
		)
		expect((deOutra.error as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
		expect((deOutra.error as BaseError).publicDetails).toBeUndefined()
	})
})
