import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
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
import { ZodError } from 'zod'
import { CadastrarCliente } from './CadastrarCliente'

const CPF_VALIDO = '52998224725'

/** Hub sem admin: o Gerente vê todos os clientes e, desde 28/09, também cadastra. */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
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
	primeiroImovel: true,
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

	it('com a renda no pedido, o cliente nasce com ela (spec 2026-09-28)', async () => {
		const { clienteId } = await usecase.execute(
			pedido({ renda: { tipo: TipoRenda.FORMAL, valorMensalCentavos: 300000 } }),
			corretor,
		)

		expect((await clientes.findById(clienteId))?.renda?.props()).toEqual({
			tipo: TipoRenda.FORMAL,
			valorMensalCentavos: 300000,
		})
	})

	it('sem a renda, o cliente nasce sem ela', async () => {
		const { clienteId } = await usecase.execute(pedido(), corretor)
		expect((await clientes.findById(clienteId))?.renda).toBeNull()
	})

	it('com o estado civil no pedido, o cliente nasce com ele (task 57)', async () => {
		const { clienteId } = await usecase.execute(pedido({ estadoCivil: EstadoCivil.CASADO }), corretor)
		expect((await clientes.findById(clienteId))?.estadoCivil).toBe(EstadoCivil.CASADO)
	})

	it('sem o estado civil (site de antes da task 57), o cliente nasce sem ele', async () => {
		const { clienteId } = await usecase.execute(pedido(), corretor)
		expect((await clientes.findById(clienteId))?.estadoCivil).toBeNull()
	})

	it('estado civil fora da lista é recusado na entrada, sem cadastrar', async () => {
		const { error } = await tryCatchAsync(() =>
			usecase.execute(pedido({ estadoCivil: 'NAMORANDO' as EstadoCivil }), corretor),
		)
		expect(error).toBeDefined()
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	/** Como a renda, o estado civil é dado pessoal e fica no cliente, não na trilha. */
	it('a auditoria não leva o estado civil', async () => {
		await usecase.execute(pedido({ estadoCivil: EstadoCivil.SOLTEIRO }), corretor)
		const [evento] = await eventosDe('cadastrar_cliente')
		expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID, leadId: expect.any(String) })
	})

	/** Task 84 (reunião de 08/10): "É o seu primeiro imóvel?" é obrigatório no cadastro do Hub. */
	it('grava a resposta do primeiro imóvel, sim e não', async () => {
		const sim = await usecase.execute(pedido(), corretor)
		expect((await clientes.findById(sim.clienteId))?.primeiroImovel).toBe(true)

		const nao = await usecase.execute(pedido({ cpf: '153.509.460-56', primeiroImovel: false }), corretor)
		expect((await clientes.findById(nao.clienteId))?.primeiroImovel).toBe(false)
	})

	it('sem a resposta do primeiro imóvel, recusa na entrada e não cadastra', async () => {
		const { primeiroImovel: _, ...semResposta } = pedido()
		const { error } = await tryCatchAsync(() => usecase.execute(semResposta, corretor))
		// a recusa é a do campo, e não outra qualquer: um erro de CPF ou de banco também seria "definido"
		expect(error).toBeInstanceOf(ZodError)
		expect((error as ZodError).issues.map(i => i.path.join('.'))).toEqual(['primeiroImovel'])
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('resposta do primeiro imóvel que não é sim ou não é recusada', async () => {
		const { error } = await tryCatchAsync(() =>
			usecase.execute(pedido({ primeiroImovel: 'talvez' }), corretor),
		)
		expect(error).toBeInstanceOf(ZodError)
		expect((error as ZodError).issues.map(i => i.path.join('.'))).toEqual(['primeiroImovel'])
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('a auditoria não leva o primeiro imóvel', async () => {
		await usecase.execute(pedido({ primeiroImovel: false }), corretor)
		const [evento] = await eventosDe('cadastrar_cliente')
		expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID, leadId: expect.any(String) })
	})

	it('valor de renda zero é recusado na entrada, sem cadastrar', async () => {
		const { error } = await tryCatchAsync(() =>
			usecase.execute(pedido({ renda: { tipo: TipoRenda.FORMAL, valorMensalCentavos: 0 } }), corretor),
		)
		expect(error).toBeDefined()
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('o corretor cadastra o cliente com os quatro campos, já normalizados', async () => {
		const { clienteId } = await usecase.execute(pedido(), corretor)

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
			const { error } = await tryCatchAsync(() => usecase.execute(pedido(faltando), corretor))
			expect(error).toBeTruthy()
		}
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('CPF já cadastrado é recusado, e o cliente existente não muda', async () => {
		const { clienteId } = await usecase.execute(pedido(), corretor)

		const { error } = await tryCatchAsync(() => usecase.execute(pedido({ nome: 'Outro Nome' }), corretor))

		expect((error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		// Na própria carteira: a recusa leva o id, e a A14.1 abre o cliente.
		expect((error as BaseError).publicDetails).toEqual({ clienteId })
		const [linha] = await db.select().from(cliente).where(eq(cliente.id, clienteId))
		expect(linha?.nome).toBe('Thiago Souza')
		expect(linha?.corretorId).toBe(CORRETOR_ID)
	})

	it('dois cadastros simultâneos do mesmo CPF: um entra, o outro recebe CPF já cadastrado com o id de quem entrou', async () => {
		const resultados = await Promise.allSettled([
			usecase.execute(pedido(), corretor),
			usecase.execute(pedido({ nome: 'Concorrente' }), corretor),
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
		const { error } = await tryCatchAsync(() => usecase.execute(pedido({ cpf: '111.111.111-11' }), corretor))
		expect(error).toBeTruthy()
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('nome em branco e telefone curto são erro de entrada', async () => {
		for (const errado of [{ nome: '   ' }, { telefone: '9999' }, { email: 'sem-arroba' }]) {
			const { error } = await tryCatchAsync(() => usecase.execute(pedido(errado), corretor))
			expect(error).toBeTruthy()
		}
	})

	/** Hub sem admin: o corretor só cadastra na própria carteira — não é mais uma escolha. */
	/** Task 60: o lead é a porta de entrada de todo cliente, e o do Hub nasce no cadastro. */
	it('o cadastro abre o lead do cliente em NOVO, com quem cadastrou como corretor de origem', async () => {
		const { clienteId, leadId } = await usecase.execute(pedido(), corretor)

		const [linha] = await db.select().from(lead).where(eq(lead.clienteId, clienteId))
		expect(linha?.id).toBe(leadId)
		expect(linha?.estado).toBe('NOVO')
		expect(linha?.corretorOrigemId).toBe(CORRETOR_ID)
	})

	it('o CPF repetido não abre lead nenhum', async () => {
		await usecase.execute(pedido(), corretor)
		await tryCatchAsync(() => usecase.execute(pedido({ nome: 'De novo' }), corretor))

		expect(await db.select().from(lead)).toHaveLength(1)
	})

	it('o cliente sempre nasce na carteira de quem cadastra', async () => {
		const { clienteId } = await usecase.execute(pedido(), outroCorretor)
		expect((await clientes.findById(clienteId))?.corretorId?.value).toBe(OUTRO_CORRETOR)
	})

	/**
	 * Revisão de 28/09 da decisão 11: o Gerente também cadastra. Desde a task 60 o cliente dele fica sem
	 * corretor, com o lead na fila do Gerente, até a atribuição (task 63): a distribuição pelo de menos
	 * clientes em atendimento acabou.
	 */
	describe('o Gerente cadastra', () => {
		it('o cliente fica sem corretor, com o lead na fila, sem corretor de origem', async () => {
			const { clienteId, leadId } = await usecase.execute(pedido(), gerente)

			const salvo = await clientes.findById(clienteId)
			expect(salvo?.corretorId).toBeNull()
			expect(salvo?.origem).toBe('HUB')
			const [linha] = await db.select().from(lead).where(eq(lead.id, leadId))
			expect([linha?.clienteId, linha?.estado, linha?.corretorOrigemId]).toEqual([clienteId, 'NOVO', null])
		})

		it('sem corretor ativo, cadastra do mesmo jeito: ninguém recebe o cliente na hora', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.papel, Papel.CORRETOR))

			const { clienteId } = await usecase.execute(pedido(), gerente)

			expect(await clientes.findById(clienteId)).not.toBeNull()
		})

		it('CPF já cadastrado em qualquer carteira leva o id: o Gerente vê todos os clientes', async () => {
			const { clienteId } = await usecase.execute(pedido(), outroCorretor)

			const { error } = await tryCatchAsync(() => usecase.execute(pedido(), gerente))

			expect((error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
			expect((error as BaseError).publicDetails).toEqual({ clienteId })
		})

		it('audita o cadastro sem corretor e com o lead', async () => {
			const { leadId } = await usecase.execute(pedido(), gerente)

			const [evento] = await eventosDe('cadastrar_cliente')
			expect(evento?.autorId).toBe(ADMIN_ID)
			expect(evento?.dados).toEqual({ corretorId: null, leadId })
		})
	})

	/**
	 * A14.1 com alcance (fase 1C da spec `2026-09-23-hub-sem-admin-design.md`): o CPF da carteira de
	 * quem cadastra devolve o id; o de outra carteira não devolve dado nenhum.
	 */
	describe('CPF já cadastrado, com o alcance de quem cadastra', () => {
		it('na carteira do corretor: a recusa leva o id do cliente', async () => {
			const { clienteId } = await usecase.execute(pedido(), corretor)

			const { error } = await tryCatchAsync(() => usecase.execute(pedido({ nome: 'De novo' }), corretor))

			expect((error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
			expect((error as BaseError).publicDetails).toEqual({ clienteId })
		})

		it('na carteira de outro corretor: CLIENTE_FORA_DA_CARTEIRA, sem dado nenhum', async () => {
			const { clienteId } = await usecase.execute(pedido(), corretor)

			const { error } = await tryCatchAsync(() =>
				usecase.execute(pedido({ nome: 'Outro Nome' }), outroCorretor),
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

			const { error } = await tryCatchAsync(() => usecase.execute(pedido(), corretor))

			expect((error as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
			expect((error as BaseError).publicDetails).toBeUndefined()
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
					usecase.execute(pedido(), corretor),
					usecase.execute(pedido({ nome: 'Outro Nome' }), outroCorretor),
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
		const saida = await usecase.execute(pedido(), corretor)

		expect(Object.keys(saida).sort()).toEqual(['clienteId', 'leadId', 'resultado'])
		const [evento] = await eventosDe('cadastrar_cliente')
		expect(evento?.clienteId).toBe(saida.clienteId)
		expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID, leadId: expect.any(String) })
		expect(evento?.autorId).toBe(CORRETOR_ID)
	})

	/**
	 * Task 58 (decisão 2 da supertask de 29/09): o Serasa saiu do fluxo. Com o bureau configurado, e
	 * qualquer que seja o veredito dele, o cadastro não consulta: cliente do Hub sem jornada,
	 * `resultado: null`. O `consentimento` deixou de ser exigido; o do site de antes é aceito e ignorado.
	 * Desde a task 60 o cadastro abre o lead (a porta de entrada de todo cliente), sem consulta.
	 */
	describe('sem consulta de crédito', () => {
		for (const cenario of ['LIBERA', 'BLOQUEIA', 'FALHA'] as const) {
			it(`bureau configurado (${cenario}): não consulta, sem jornada, resultado null`, async () => {
				bureau.cenario = cenario
				const saida = await usecase.execute(pedido(), corretor)

				expect(saida).toEqual({ clienteId: saida.clienteId, resultado: null, leadId: saida.leadId })
				expect(bureau.consultados).toHaveLength(0)
				expect(await db.select().from(consultaSerasa)).toHaveLength(0)
				expect(await jornadas.findByClienteId(saida.clienteId)).toBeNull()
				expect((await clientes.findById(saida.clienteId))?.origem).toBe('HUB')
			})
		}

		it('o consentimento do site de antes é aceito, e não vai à auditoria', async () => {
			const saida = await usecase.execute(pedido({ consentimento: true }), corretor)

			expect(await clientes.findById(saida.clienteId)).not.toBeNull()
			const [evento] = await eventosDe('cadastrar_cliente')
			expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID, leadId: expect.any(String) })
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

	it('sem bureau, o estado civil do pedido também é gravado', async () => {
		const { clienteId } = await usecase.execute(pedido({ estadoCivil: EstadoCivil.VIUVO }), corretor)
		expect((await clientes.findById(clienteId))?.estadoCivil).toBe(EstadoCivil.VIUVO)
	})

	it('sem bureau, a renda do pedido também é gravada', async () => {
		const { clienteId } = await usecase.execute(pedido({ renda: { tipo: TipoRenda.INFORMAL } }), corretor)
		expect((await clientes.findById(clienteId))?.renda?.tipo).toBe(TipoRenda.INFORMAL)
	})

	it('cadastra o cliente do Hub sem jornada e sem consulta', async () => {
		const saida = await usecase.execute(pedido(), corretor)

		expect(saida).toEqual({ clienteId: saida.clienteId, resultado: null, leadId: saida.leadId })
		const salvo = await clientes.findById(saida.clienteId)
		expect(salvo?.origem).toBe('HUB')
		expect(salvo?.corretorId?.value).toBe(CORRETOR_ID)
		expect(await db.select().from(jornada)).toHaveLength(0)
		expect(await db.select().from(consultaSerasa)).toHaveLength(0)
		const [evento] = await eventosDe('cadastrar_cliente')
		expect(evento?.dados).toEqual({ corretorId: CORRETOR_ID, leadId: expect.any(String) })
	})

	it('valida como no modo com bureau: CPF repetido', async () => {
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

		const deOutra = await tryCatchAsync(() => usecase.execute(pedido(), outroCorretor))
		expect((deOutra.error as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
		expect((deOutra.error as BaseError).publicDetails).toBeUndefined()
	})
})
