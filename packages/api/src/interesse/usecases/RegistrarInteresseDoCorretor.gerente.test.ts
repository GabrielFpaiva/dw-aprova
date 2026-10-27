import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { CarteiraDoCorretor } from '@equipe/repositories'
import { PreferenciaAndar } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { AceitarLead, EnviarLead } from '@lead/usecases'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, interesse, visita } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarVisita,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { eq, sql } from 'drizzle-orm'
import { RegistrarInteresseDoCorretor } from './RegistrarInteresseDoCorretor'

const AGORA = new Date('2026-10-27T14:00:00.000Z')

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const corretor: AuthenticatedUser = {
	id: CORRETOR_ID,
	email: 'corretor@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}
const como = (usuario: AuthenticatedUser, tx?: ExecutionContext['tx']): ExecutionContext => ({ usuario, tx })

/** Espera o banco relatar uma sessão bloqueada por outra (o molde do `AceitarLead.corrida.test`). */
const alguemEsperandoTrava = async (timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

/** CPF válido a cada chamada: o `criarCliente` monta um que a entidade recusa ao ler (o molde do `AceitarLead.corrida.test`). */
let sequencia = 400_000_000
const cpfValido = () => {
	sequencia += 7919
	const base = String(sequencia).padStart(9, '0').slice(-9).split('').map(Number)
	const digito = (numeros: number[]) => {
		const soma = numeros.reduce((total, n, i) => total + n * (numeros.length + 1 - i), 0)
		const resto = (soma * 10) % 11
		return resto === 10 ? 0 : resto
	}
	const primeiro = digito(base)
	return [...base, primeiro, digito([...base, primeiro])].join('')
}

/** O código do erro, ou nulo quando a promessa resolve (o molde do `AceitarLead.corrida.test`). */
const codigoDe = async (promessa: Promise<unknown>) => {
	try {
		await promessa
	} catch (erro) {
		return (erro as BaseError).code ?? (erro as { cause?: { code?: string } }).cause?.code ?? String(erro)
	}
	return null
}

const corretorDoCliente = async (id: string) =>
	(await db.select({ c: cliente.corretorId }).from(cliente).where(eq(cliente.id, id)))[0]?.c
const corretorDoInteresse = async (id: string) =>
	(await db.select({ c: interesse.corretorId }).from(interesse).where(eq(interesse.id, id)))[0]?.c
const corretorDaVisita = async (id: string) =>
	(await db.select({ c: visita.corretorId }).from(visita).where(eq(visita.id, id)))[0]?.c

/**
 * Task 118, D-4 e C-9: a gerente que registra interesse de cliente sem corretor fica com o cliente, na mesma
 * transação, com os interesses vivos e as visitas agendadas dele sem dono. Integração: o `Mock*` não tem o
 * trigger da carteira nem move interesses.
 */
describe('RegistrarInteresseDoCorretor · gerente (task 118)', () => {
	let testBed: TestBed
	let registrar: RegistrarInteresseDoCorretor
	let enviar: EnviarLead
	let aceitar: AceitarLead

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INTERESSE_REGISTRY,
				CLIENTE_REGISTRY,
				ESTOQUE_REGISTRY,
				LEAD_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				VISITA_REGISTRY,
			],
			tables: TABELAS,
		})
		registrar = testBed.resolve(RegistrarInteresseDoCorretor)
		enviar = testBed.resolve(EnviarLead)
		aceitar = testBed.resolve(AceitarLead)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		setSystemTime(AGORA)
	})

	afterEach(() => {
		setSystemTime()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** O cliente sem corretor, com um interesse vivo noutro prédio e uma visita agendada nele, ambos sem dono. */
	const semDono = async () => {
		const c = await criarCliente({ cpf: cpfValido(), corretorId: null })
		const outroPredio = (await criarEmpreendimento()).id
		const vivo = await criarInteresse({
			clienteId: c.id,
			unidadeId: null,
			empreendimentoId: outroPredio,
			preferenciaAndar: PreferenciaAndar.TERREO,
			corretorId: null,
		})
		const agendada = await criarVisita({
			interesseId: vivo.id,
			clienteId: c.id,
			empreendimentoId: outroPredio,
			unidadeId: null,
			corretorId: null,
			inicioEm: new Date('2026-10-29T13:00:00.000Z'),
		})
		return { clienteId: c.id, outroPredio, vivoId: vivo.id, visitaId: agendada.id }
	}

	it('cliente sem corretor: o interesse novo, o cliente, o outro vivo e a visita agendada ficam com ela', async () => {
		const { clienteId, vivoId, visitaId } = await semDono()
		const predio = (await criarEmpreendimento()).id

		const { id } = await registrar.execute(
			{ clienteId, empreendimentoId: predio, preferenciaAndar: PreferenciaAndar.ULTIMO },
			como(gerente),
		)

		expect(await corretorDoInteresse(id)).toBe(ADMIN_ID)
		expect(await corretorDoCliente(clienteId)).toBe(ADMIN_ID)
		expect(await corretorDoInteresse(vivoId)).toBe(ADMIN_ID)
		expect(await corretorDaVisita(visitaId)).toBe(ADMIN_ID)
		const [evento] = await eventosDe('registrar_interesse_do_corretor')
		expect(evento?.entidadeId).toBe(id)
		expect((evento?.dados as Record<string, unknown> | undefined)?.clienteAssumido).toBe(true)
	})

	it('o interesse vivo reaproveitado, mesmo andar: ele e o cliente ficam com ela, e o evento diz que assumiu', async () => {
		const { clienteId, outroPredio, vivoId, visitaId } = await semDono()

		const { id } = await registrar.execute(
			{ clienteId, empreendimentoId: outroPredio, preferenciaAndar: PreferenciaAndar.TERREO },
			como(gerente),
		)

		expect(id).toBe(vivoId)
		expect(await corretorDoInteresse(vivoId)).toBe(ADMIN_ID)
		expect(await corretorDoCliente(clienteId)).toBe(ADMIN_ID)
		expect(await corretorDaVisita(visitaId)).toBe(ADMIN_ID)
		const eventos = await eventosDe('registrar_interesse_do_corretor')
		expect(eventos).toHaveLength(1)
		expect(eventos[0]?.entidadeId).toBe(vivoId)
		expect((eventos[0]?.dados as Record<string, unknown> | undefined)?.clienteAssumido).toBe(true)
	})

	it('o interesse vivo reaproveitado com andar novo: troca o andar e fica com ela', async () => {
		const { clienteId, outroPredio, vivoId } = await semDono()

		await registrar.execute(
			{ clienteId, empreendimentoId: outroPredio, preferenciaAndar: PreferenciaAndar.ULTIMO },
			como(gerente),
		)

		const [linha] = await db.select().from(interesse).where(eq(interesse.id, vivoId))
		expect(linha?.corretorId).toBe(ADMIN_ID)
		expect(linha?.preferenciaAndar).toBe(PreferenciaAndar.ULTIMO)
		expect(await corretorDoCliente(clienteId)).toBe(ADMIN_ID)
	})

	it('cliente com corretor: o interesse vai em nome dele, e o cliente não muda (#343)', async () => {
		const c = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
		const predio = (await criarEmpreendimento()).id

		const { id } = await registrar.execute(
			{ clienteId: c.id, empreendimentoId: predio, preferenciaAndar: PreferenciaAndar.TERREO },
			como(gerente),
		)

		expect(await corretorDoInteresse(id)).toBe(CORRETOR_ID)
		expect(await corretorDoCliente(c.id)).toBe(CORRETOR_ID)
		const [evento] = await eventosDe('registrar_interesse_do_corretor')
		expect(evento?.dados as Record<string, unknown>).not.toHaveProperty('clienteAssumido')
	})

	it('cliente com corretor, o mesmo andar de novo: INTERESSE_JA_REGISTRADO, e não um 500', async () => {
		const c = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
		const predio = (await criarEmpreendimento()).id
		const pedido = { clienteId: c.id, empreendimentoId: predio, preferenciaAndar: PreferenciaAndar.TERREO }
		await registrar.execute(pedido, como(gerente))

		expect(await codigoDe(registrar.execute(pedido, como(gerente)))).toBe('INTERESSE_JA_REGISTRADO')
		expect(await eventosDe('registrar_interesse_do_corretor')).toHaveLength(1)
	})

	/**
	 * Revisão da branch, achado 1: o trigger da carteira trava a linha do usuário gravado em `corretor_id`
	 * (`FOR SHARE`). A saída de carteira trava o usuário (`FOR NO KEY UPDATE`) e depois reescreve os clientes dele;
	 * quem travava o cliente antes do usuário fechava o círculo (40P01). Agora o usuário vem antes do cliente.
	 */
	it('a saída de carteira da gerente ao mesmo tempo: sem deadlock', async () => {
		const c = await criarCliente({ cpf: cpfValido(), corretorId: ADMIN_ID })
		const predio = (await criarEmpreendimento()).id

		let registro: Promise<string | null> = Promise.resolve('não começou')
		const fora = codigoDe(
			db.transaction(async tx => {
				// o molde do `transferirCarteira`: os dois usuários travados na ordem do id, e a própria transferência
				for (const id of [ADMIN_ID, CORRETOR_ID].sort()) {
					await tx.execute(sql`select id from usuario where id = ${id} for no key update`)
				}
				registro = codigoDe(
					registrar.execute(
						{ clienteId: c.id, empreendimentoId: predio, preferenciaAndar: PreferenciaAndar.TERREO },
						como(gerente),
					),
				)
				expect(await alguemEsperandoTrava()).toBe(true)
				await testBed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor).transferir(ADMIN_ID, CORRETOR_ID, tx)
			}),
		)

		/**
		 * Os dois lados terminam sem erro, e não só "sem 40P01": a falha do `alguemEsperandoTrava` dentro da transação
		 * de fora vira o código de `fora`, e a corrida que não aconteceu passaria (2ª revisão da task 118).
		 */
		expect([await fora, await registro]).toEqual([null, null])
		// a gerente esperou a saída e relê o cliente já do corretor: o interesse vai em nome dele
		expect(await corretorDoCliente(c.id)).toBe(CORRETOR_ID)
		const doCliente = await db.select().from(interesse).where(eq(interesse.clienteId, c.id))
		expect(doCliente.map(i => i.corretorId)).toEqual([CORRETOR_ID])
	})

	it('o corretor não alcança cliente sem corretor: nada muda para ele', async () => {
		const { clienteId } = await semDono()
		const predio = (await criarEmpreendimento()).id

		const erro = await erroDe(
			registrar.execute(
				{ clienteId, empreendimentoId: predio, preferenciaAndar: PreferenciaAndar.TERREO },
				como(corretor),
			),
		)

		expect(erro.code).toBe('CLIENTE_NAO_ENCONTRADO')
		expect(await corretorDoCliente(clienteId)).toBeNull()
	})

	/**
	 * C-9b: o aceite de um envio a corretor e o registro da gerente no mesmo cliente sem corretor. Os dois travam a
	 * linha do cliente (`travarSemChave`); nas duas ordens, cliente e interesse terminam com o mesmo dono. Quem
	 * aceita depois leva o cliente com o interesse novo (D-4: o aceite vence).
	 */
	describe('AceitarLead(X) × RegistrarInteresseDoCorretor(G), cliente sem corretor', () => {
		const comEnvio = async () => {
			const c = await criarCliente({ cpf: cpfValido(), corretorId: null })
			const l = await criarLead({ clienteId: c.id, estado: 'CONTATO_PENDENTE' })
			const { envioId } = await enviar.execute({ id: l.id, corretorId: CORRETOR_ID }, como(gerente))
			const predio = (await criarEmpreendimento()).id
			return { clienteId: c.id, envioId, predio }
		}

		it('o aceite primeiro: a gerente, que esperou a trava, registra em nome do corretor e não assume', async () => {
			const { clienteId, envioId, predio } = await comEnvio()

			let registro: Promise<{ id: string }> | undefined
			await db.transaction(async tx => {
				await aceitar.execute({ id: envioId }, como(corretor, tx))
				registro = registrar.execute(
					{ clienteId, empreendimentoId: predio, preferenciaAndar: PreferenciaAndar.TERREO },
					como(gerente),
				)
				expect(await alguemEsperandoTrava()).toBe(true)
			})
			const { id } = await (registro as NonNullable<typeof registro>)

			expect(await corretorDoCliente(clienteId)).toBe(CORRETOR_ID)
			expect(await corretorDoInteresse(id)).toBe(CORRETOR_ID)
			const [evento] = await eventosDe('registrar_interesse_do_corretor')
			expect(evento?.dados as Record<string, unknown>).not.toHaveProperty('clienteAssumido')
		})

		it('a gerente primeiro: o aceite, que esperou a trava, leva o cliente e o interesse novo', async () => {
			const { clienteId, envioId, predio } = await comEnvio()

			let id = ''
			let aceite: Promise<string | null> = Promise.resolve('não começou')
			await db.transaction(async tx => {
				id = (
					await registrar.execute(
						{ clienteId, empreendimentoId: predio, preferenciaAndar: PreferenciaAndar.TERREO },
						como(gerente, tx),
					)
				).id
				aceite = codigoDe(aceitar.execute({ id: envioId }, como(corretor)))
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			expect(await aceite).toBeNull()
			expect(await corretorDoCliente(clienteId)).toBe(CORRETOR_ID)
			expect(await corretorDoInteresse(id)).toBe(CORRETOR_ID)
		})
	})
})
