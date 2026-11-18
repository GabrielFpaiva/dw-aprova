import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { consultaSerasa, lead } from '@shared/db/drizzle/schema'
import { type MockProvaDeVidaProvider, ProvaDeVidaProvider } from '@shared/provaDeVida'
import { SHARED_REGISTRY } from '@shared/registry'
import { BUREAU_MOCK_REGISTRY, eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { AvaliarCreditoDaJornada } from './AvaliarCreditoDaJornada'
import { LiberarJornadaSemConsulta } from './LiberarJornadaSemConsulta'

/**
 * O passo de crédito do app sem o Serasa (task 58, decisão 2 da supertask de 29/09): a jornada sai
 * de `CPF_INFORMADO` direto para `PODE_CONTINUAR`, sem ir ao bureau — nem com ele configurado.
 */
describe('AvaliarCreditoDaJornada', () => {
	let bed: TestBed
	let usecase: AvaliarCreditoDaJornada
	let bureau: MockConsultaCreditoProvider
	let jornadas: JornadaRepository
	let clienteId: string
	const doApp = () => ({ clienteId })

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				LEAD_REGISTRY,
				CREDITO_REGISTRY,
				BUREAU_MOCK_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = bed.resolve(AvaliarCreditoDaJornada)
		bureau = bed.resolve(ConsultaCreditoProvider)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		// o bureau de mentira bloquearia: se fosse chamado, a jornada iria para BLOQUEADO_CORRETOR
		bureau.cenario = 'BLOQUEIA'
		bureau.consultados.length = 0
		const cliente = Cliente.create({ cpf: '52998224725' })
		// com nome e telefone: sem eles, toda tela é a do contato (task 119, D-2)
		cliente.informarDados({ nome: 'Maria da Silva', telefone: '83998765432' })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		clienteId = cliente.id.value
		await jornadas.save(Jornada.create({ clienteId }))
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('o app segue para a identidade, sem consulta, sem lead e com o bureau configurado', async () => {
		expect(await usecase.execute({}, doApp())).toEqual({
			estado: EstadoJornada.PODE_CONTINUAR,
			telaAtual: TelaId.IDENTIDADE_INTRO,
		})
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		expect(bureau.consultados).toHaveLength(0)
		expect(await db.select().from(consultaSerasa)).toHaveLength(0)
		expect(await db.select().from(lead)).toHaveLength(0)
	})

	it('a passagem fica na auditoria, em nome do cliente', async () => {
		await usecase.execute({}, doApp())
		const [evento] = await eventosDe('liberar_jornada_sem_consulta')
		expect(evento?.autorTipo).toBe('CLIENTE')
		expect(evento?.dados).toEqual({ de: EstadoJornada.CPF_INFORMADO, para: EstadoJornada.PODE_CONTINUAR })
	})

	/**
	 * Review da #177: a rota é pública com o token do app, e o evento é append-only. Chamada que não
	 * muda nada não grava evento, senão cada toque repetido enchia a auditoria.
	 */
	it('chamada repetida só devolve onde a jornada está, sem evento novo', async () => {
		await usecase.execute({}, doApp())
		const segunda = await usecase.execute({}, doApp())

		expect(segunda.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		expect(await eventosDe('liberar_jornada_sem_consulta')).toHaveLength(1)
	})

	it('dois toques ao mesmo tempo: um passa, o outro vê a jornada liberada; um evento só', async () => {
		const saidas = await Promise.all([usecase.execute({}, doApp()), usecase.execute({}, doApp())])

		expect(saidas.map(s => s.estado)).toEqual([EstadoJornada.PODE_CONTINUAR, EstadoJornada.PODE_CONTINUAR])
		expect(await eventosDe('liberar_jornada_sem_consulta')).toHaveLength(1)
	})

	/** Task 85: não se libera por aqui, mas também não prende o cliente — ele vai explorar os imóveis. */
	it('a jornada bloqueada pelo bureau (antes da task 58) não se libera por aqui, nem grava evento', async () => {
		const jornada = await jornadas.findByClienteId(clienteId)
		jornada!.serasaBloqueou()
		await jornadas.save(jornada!)

		expect((await usecase.execute({}, doApp())).telaAtual).toBe(TelaId.EXPLORAR)
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
		expect(await eventosDe('liberar_jornada_sem_consulta')).toHaveLength(0)
	})

	it('a passagem, chamada fora de CPF_INFORMADO, recusa sem gravar nada', async () => {
		const liberar = bed.resolve<LiberarJornadaSemConsulta>(LiberarJornadaSemConsulta)
		await liberar.execute({ clienteId }, doApp())

		expect((await liberar.execute({ clienteId }, doApp()).catch(e => e)).code).toBe('TRANSICAO_INVALIDA')
		expect(await eventosDe('liberar_jornada_sem_consulta')).toHaveLength(1)
	})

	it('sem token de cliente é NAO_AUTENTICADO; sem jornada, JORNADA_NAO_ENCONTRADA', async () => {
		expect((await usecase.execute({}, {}).catch(e => e)).code).toBe('NAO_AUTENTICADO')
		expect((await usecase.execute({}, { clienteId: crypto.randomUUID() }).catch(e => e)).code).toBe(
			'JORNADA_NAO_ENCONTRADA',
		)
	})

	it('a tela que devolve segue a do GET /jornada: sem a identidade ligada, o explorar (task 29, frente 4)', async () => {
		const provaDeVida = bed.resolve<MockProvaDeVidaProvider>(ProvaDeVidaProvider)
		provaDeVida.configurado = false
		try {
			expect(await usecase.execute({}, doApp())).toEqual({
				estado: EstadoJornada.PODE_CONTINUAR,
				telaAtual: TelaId.EXPLORAR,
			})
		} finally {
			provaDeVida.configurado = true
		}
		expect((await usecase.execute({}, doApp())).telaAtual).toBe(TelaId.IDENTIDADE_INTRO)
	})

	it('sem nome ou sem telefone no cadastro, a tela do contato, antes da regra da identidade (task 119, C-D1)', async () => {
		const clientes = bed.resolve<ClienteRepository>(ClienteRepository)
		const sem = Cliente.create({ cpf: '11144477735' })
		await clientes.save(sem)
		await jornadas.save(Jornada.create({ clienteId: sem.id.value }))
		const provaDeVida = bed.resolve<MockProvaDeVidaProvider>(ProvaDeVidaProvider)
		provaDeVida.configurado = false
		try {
			expect(await usecase.execute({}, { clienteId: sem.id.value })).toEqual({
				estado: EstadoJornada.PODE_CONTINUAR,
				telaAtual: TelaId.DADOS_DE_CONTATO,
			})
		} finally {
			provaDeVida.configurado = true
		}
	})
})
