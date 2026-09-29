import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { ResultadoConsulta } from '@credito/enums'
import { INSTANCE_REGISTRY } from '@credito/registry'
import { INTERVALO_ENTRE_TENTATIVAS_MS, JANELA_DE_REUSO_DIAS, TETO_DE_TENTATIVAS } from '@credito/regras'
import { Papel } from '@shared/auth/Papel'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { consultaSerasa } from '@shared/db/drizzle/schema'
import {
	BUREAU_MOCK_REGISTRY,
	CORRETOR_ID,
	eventosDe,
	relogioControlavel,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { ConsultarCredito } from './ConsultarCredito'

const CPF = '52998224725'
const DIA = 24 * 60 * 60 * 1000
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('ConsultarCredito', () => {
	let bed: TestBed
	let usecase: ConsultarCredito
	let bureau: MockConsultaCreditoProvider
	let relogio: ReturnType<typeof relogioControlavel>

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, BUREAU_MOCK_REGISTRY],
			tables: TABELAS,
		})
		relogio = relogioControlavel(bed.container, new Date('2026-09-23T12:00:00Z'))
		usecase = bed.resolve(ConsultarCredito)
		bureau = bed.resolve(ConsultaCreditoProvider)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bureau.cenario = 'LIBERA'
		bureau.consultados.length = 0
		usecase.limiteMs = 8_000
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('consulta, grava com autor e consentimento, e audita sem CPF', async () => {
		const saida = await usecase.execute({ cpf: '529.982.247-25', consentimento: true }, corretor)

		expect(saida).toMatchObject({ resultado: ResultadoConsulta.LIBERADO, reusada: false })
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha).toMatchObject({
			cpf: CPF,
			resultado: 'LIBERADO',
			autorId: CORRETOR_ID,
			consentimento: true,
			tentativas: 1,
		})
		const [evento] = await eventosDe('consultar_credito')
		expect(evento?.dados).toEqual({ resultado: 'LIBERADO', reusada: false, tentativas: 1 })
		expect(evento?.clienteId).toBeNull()
	})

	it('reusa dentro da janela sem chamar o bureau nem gravar linha nova', async () => {
		bureau.cenario = 'BLOQUEIA'
		const primeira = await usecase.execute({ cpf: CPF }, corretor)
		relogio.avancar((JANELA_DE_REUSO_DIAS - 1) * DIA)
		bureau.cenario = 'LIBERA'

		const segunda = await usecase.execute({ cpf: CPF }, corretor)

		expect(segunda).toEqual({
			consultaId: primeira.consultaId,
			autorId: primeira.autorId,
			resultado: ResultadoConsulta.BLOQUEADO,
			reusada: true,
		})
		expect(bureau.consultados).toHaveLength(1)
		expect(await db.select().from(consultaSerasa)).toHaveLength(1)
	})

	it('fora da janela consulta de novo', async () => {
		await usecase.execute({ cpf: CPF }, corretor)
		relogio.avancar(JANELA_DE_REUSO_DIAS * DIA)

		const segunda = await usecase.execute({ cpf: CPF }, corretor)

		expect(segunda.reusada).toBe(false)
		expect(bureau.consultados).toHaveLength(2)
	})

	it('falha do bureau não lança: grava FALHOU com o código', async () => {
		bureau.cenario = 'FALHA'
		const saida = await usecase.execute({ cpf: CPF }, corretor)

		expect(saida.resultado).toBe(ResultadoConsulta.FALHOU)
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha).toMatchObject({ resultado: 'FALHOU', erro: 'BUREAU_INDISPONIVEL' })
	})

	it('o teto de tempo dispara e vira FALHOU', async () => {
		bureau.cenario = 'SEM_RESPOSTA'
		usecase.limiteMs = 20

		const saida = await usecase.execute({ cpf: CPF }, corretor)

		expect(saida.resultado).toBe(ResultadoConsulta.FALHOU)
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha?.erro).toBe('SEM_RESPOSTA')
	})

	it('FALHOU não é reusada, e a consulta seguinte atualiza a pendente em vez de abrir outra', async () => {
		bureau.cenario = 'FALHA'
		const primeira = await usecase.execute({ cpf: CPF }, corretor)
		bureau.cenario = 'LIBERA'
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)

		const segunda = await usecase.execute({ cpf: CPF }, corretor)

		expect(segunda).toMatchObject({
			consultaId: primeira.consultaId,
			resultado: ResultadoConsulta.LIBERADO,
			reusada: false,
		})
		const linhas = await db.select().from(consultaSerasa)
		expect(linhas).toHaveLength(1)
		expect(linhas[0]).toMatchObject({ resultado: 'LIBERADO', tentativas: 2, erro: null })
	})

	/**
	 * A `FALHOU` aberta pelo app não tem autor nem consentimento. Quando o corretor cadastra o mesmo
	 * CPF no Hub, é a consulta dele que vai ao bureau: a linha passa a mostrar quem pediu e a
	 * autorização que ele confirmou.
	 */
	it('a tentativa do Hub sobre a FALHOU do app grava o corretor e o consentimento', async () => {
		bureau.cenario = 'FALHA'
		const primeira = await usecase.execute({ cpf: CPF }, {})
		expect((await db.select().from(consultaSerasa))[0]).toMatchObject({ autorId: null, consentimento: null })
		bureau.cenario = 'LIBERA'
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)

		const segunda = await usecase.execute({ cpf: CPF, consentimento: true }, corretor)

		expect(segunda).toMatchObject({ consultaId: primeira.consultaId, reusada: false })
		const linhas = await db.select().from(consultaSerasa)
		expect(linhas).toHaveLength(1)
		expect(linhas[0]).toMatchObject({
			resultado: 'LIBERADO',
			tentativas: 2,
			autorId: CORRETOR_ID,
			consentimento: true,
		})
	})

	// O app repete a chamada enquanto mostra "analisando": cada repetição pagava o bureau e gastava o teto.
	it('dentro do intervalo, a repetição devolve a FALHOU sem ir ao bureau nem contar tentativa', async () => {
		bureau.cenario = 'FALHA'
		const primeira = await usecase.execute({ cpf: CPF }, corretor)

		const segunda = await usecase.execute({ cpf: CPF }, corretor)

		expect(segunda).toEqual({
			consultaId: primeira.consultaId,
			autorId: primeira.autorId,
			resultado: ResultadoConsulta.FALHOU,
			reusada: true,
		})
		expect(bureau.consultados).toHaveLength(1)
		expect((await db.select().from(consultaSerasa))[0]?.tentativas).toBe(1)

		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		const terceira = await usecase.execute({ cpf: CPF }, corretor)

		expect(terceira.reusada).toBe(false)
		expect(bureau.consultados).toHaveLength(2)
		expect((await db.select().from(consultaSerasa))[0]?.tentativas).toBe(2)
	})

	/**
	 * O teto da reconsulta não é só da rotina: a consulta esgotada abriu o caminho manual (`AbrirLead`,
	 * `LiberarContinuacao`), e uma nova ida ao bureau pelo app pagaria de novo e poderia mover a
	 * jornada por cima do lead já aberto.
	 */
	it('esgotada: passado o intervalo, devolve a FALHOU sem ir ao bureau nem contar tentativa', async () => {
		bureau.cenario = 'FALHA'
		const primeira = await usecase.execute({ cpf: CPF }, corretor)
		await db
			.update(consultaSerasa)
			.set({ tentativas: TETO_DE_TENTATIVAS })
			.where(eq(consultaSerasa.id, primeira.consultaId))
		bureau.consultados.length = 0
		bureau.cenario = 'LIBERA'
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)

		const depois = await usecase.execute({ cpf: CPF }, corretor)

		expect(depois).toEqual({
			consultaId: primeira.consultaId,
			autorId: primeira.autorId,
			resultado: ResultadoConsulta.FALHOU,
			reusada: true,
		})
		expect(bureau.consultados).toHaveLength(0)
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha).toMatchObject({ resultado: 'FALHOU', tentativas: TETO_DE_TENTATIVAS })
	})

	/**
	 * A leitura antes do bureau é sem trava: a pendente pode esgotar enquanto esta chamada espera a
	 * resposta (a rotina, outra chamada). A releitura travada decide, e a resposta que chegou tarde
	 * não vira tentativa além do teto.
	 */
	it('esgotada durante a ida ao bureau: a releitura travada não conta a tentativa além do teto', async () => {
		bureau.cenario = 'FALHA'
		const primeira = await usecase.execute({ cpf: CPF }, corretor)
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		bureau.consultar = async () => {
			await db
				.update(consultaSerasa)
				.set({ tentativas: TETO_DE_TENTATIVAS })
				.where(eq(consultaSerasa.id, primeira.consultaId))
			return 'LIBERADO'
		}
		try {
			const depois = await usecase.execute({ cpf: CPF }, corretor)

			expect(depois).toEqual({
				consultaId: primeira.consultaId,
				autorId: primeira.autorId,
				resultado: ResultadoConsulta.FALHOU,
				reusada: true,
			})
			const [linha] = await db.select().from(consultaSerasa)
			expect(linha).toMatchObject({ resultado: 'FALHOU', tentativas: TETO_DE_TENTATIVAS })
		} finally {
			delete (bureau as { consultar?: unknown }).consultar
		}
	})

	it('recusa rodar dentro da transação de quem chama, antes de ir ao bureau', async () => {
		const erro = await db.transaction(tx => erroDe(usecase.execute({ cpf: CPF }, { ...corretor, tx })))

		expect(erro.code).toBe('CONSULTA_DENTRO_DE_TRANSACAO')
		expect(bureau.consultados).toHaveLength(0)
	})

	// Sem a trava por CPF, as duas não achavam pendente e abriam duas FALHOU.
	/**
	 * Quantas vezes o bureau é chamado depende de quem termina primeiro: a segunda chamada pode
	 * ainda não ver a pendente (vai ao bureau e soma uma tentativa) ou já vê-la dentro do intervalo
	 * (devolve sem ir). O que não pode variar é haver uma pendente só.
	 */
	it('duas falhas simultâneas do mesmo CPF deixam uma FALHOU só', async () => {
		bureau.cenario = 'FALHA'

		await Promise.all([usecase.execute({ cpf: CPF }, corretor), usecase.execute({ cpf: CPF }, corretor)])

		const linhas = await db.select().from(consultaSerasa)
		expect(linhas).toHaveLength(1)
		expect(linhas[0]?.resultado).toBe('FALHOU')
		expect(linhas[0]?.tentativas).toBe(bureau.consultados.length)
	})

	it('erro de programação no provider sobe', async () => {
		bureau.consultar = async () => {
			throw new TypeError('quebrou')
		}
		try {
			expect((await erroDe(usecase.execute({ cpf: CPF }, corretor))).message).toBe('quebrou')
		} finally {
			delete (bureau as { consultar?: unknown }).consultar
		}
	})
})
