import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { EnvioDoLeadRepository } from '@lead/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { IniciarNegociacao } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, interesse, negociacao, visita } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { eq, sql } from 'drizzle-orm'
import { EnviarLead } from './EnviarLead'

const AGORA = new Date('2026-09-30T14:00:00.000Z')

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
/** O corretor antigo, que tinha o cliente e age enquanto a gerente assume o lead. */
const antigo: AuthenticatedUser = {
	id: OUTRO_CORRETOR,
	email: 'outro@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}
const como = (usuario: AuthenticatedUser, tx?: ExecutionContext['tx']): ExecutionContext => ({ usuario, tx })

const codigoDe = async (promessa: Promise<unknown>) => {
	try {
		await promessa
	} catch (erro) {
		return (erro as BaseError).code ?? (erro as { cause?: { code?: string } }).cause?.code ?? String(erro)
	}
	return null
}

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

let sequencia = 500_000_000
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

/**
 * A gerente que se envia o lead (task 118, D-2) faz o envio e o aceite numa transação, e trava como o aceite:
 * usuário → cliente (`FOR NO KEY UPDATE`) → lead → envio. Aqui, contra o que o corretor antigo faz ao mesmo
 * tempo, nas duas ordens: sem deadlock, e com o resultado de negócio de quem chegou primeiro.
 */
describe('EnviarLead · a gerente a si mesma × o corretor antigo (task 118)', () => {
	let testBed: TestBed
	let enviar: EnviarLead
	let iniciar: IniciarNegociacao
	let envios: EnvioDoLeadRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				VISITA_REGISTRY,
			],
			tables: TABELAS,
		})
		enviar = testBed.resolve(EnviarLead)
		iniciar = testBed.resolve(IniciarNegociacao)
		envios = testBed.resolve(EnvioDoLeadRepository)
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

	/** O cliente do corretor antigo, com lead na fila e uma unidade à venda. */
	const doAntigo = async () => {
		const c = await criarCliente({ cpf: cpfValido(), corretorId: OUTRO_CORRETOR })
		const l = await criarLead({ clienteId: c.id, estado: 'CONTATO_PENDENTE' })
		const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
		return { clienteId: c.id, leadId: l.id, unidadeId }
	}

	const paraSi = (leadId: string, tx?: ExecutionContext['tx']) =>
		enviar.execute({ id: leadId, corretorId: ADMIN_ID }, como(gerente, tx))

	const corretorDoCliente = async (id: string) =>
		(await db.select({ corretorId: cliente.corretorId }).from(cliente).where(eq(cliente.id, id)))[0]
			?.corretorId

	/**
	 * O "Agendar visita" trava o interesse e insere a visita, cuja FK pede `KEY SHARE` no cliente. Com o
	 * cliente em `FOR UPDATE` no envio, e o envio reescrevendo o interesse depois, era deadlock (o mesmo do
	 * aceite, `AceitarLead.ts:40-43`). Com `FOR NO KEY UPDATE` a visita entra, e o envio, que esperava o
	 * interesse, a leva à gerente.
	 */
	it('Agendar visita do corretor antigo primeiro: sem deadlock, e a visita vai à gerente', async () => {
		const { clienteId, leadId, unidadeId } = await doAntigo()
		const vivo = await criarInteresse({
			clienteId,
			unidadeId,
			corretorId: OUTRO_CORRETOR,
			estado: 'CONTATO_REALIZADO',
		})
		const visitaId = crypto.randomUUID()

		let envio: Promise<string | null> = Promise.resolve(null)
		await db.transaction(async tx => {
			// o molde do `AgendarVisita`: o interesse travado, e só depois a visita
			await tx.execute(sql`select id from interesse where id = ${vivo.id} for update`)
			envio = codigoDe(paraSi(leadId))
			expect(await alguemEsperandoTrava()).toBe(true)
			await tx.execute(sql`
				insert into visita (id, interesse_id, cliente_id, unidade_id, corretor_id, inicio_em, fim_em, local)
				values (${visitaId}, ${vivo.id}, ${clienteId}, ${unidadeId}, ${OUTRO_CORRETOR},
					${new Date('2026-10-02T13:00:00Z').toISOString()}::timestamptz,
					${new Date('2026-10-02T14:00:00Z').toISOString()}::timestamptz, 'Stand')
			`)
		})

		expect(await envio).toBeNull()
		expect(await corretorDoCliente(clienteId)).toBe(ADMIN_ID)
		expect((await db.select().from(visita).where(eq(visita.id, visitaId)))[0]?.corretorId).toBe(ADMIN_ID)
		expect((await db.select().from(interesse).where(eq(interesse.id, vivo.id)))[0]?.corretorId).toBe(ADMIN_ID)
	})

	/** O espelho de `AceitarLead.corrida.test.ts:166`: quem esperou o cliente relê o interesse depois da trava. */
	it('o envio primeiro: IniciarNegociacao do corretor antigo, esperando o cliente, não abre', async () => {
		const { clienteId, leadId, unidadeId } = await doAntigo()
		const pronto = await criarInteresse({
			clienteId,
			unidadeId,
			corretorId: OUTRO_CORRETOR,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		let resultado: Promise<string | null> = Promise.resolve(null)
		await db.transaction(async tx => {
			await paraSi(leadId, tx)
			resultado = codigoDe(iniciar.execute({ interesseId: pronto.id }, como(antigo)))
			expect(await alguemEsperandoTrava()).toBe(true)
		})

		expect(await resultado).toBe('INTERESSE_NAO_ENCONTRADO')
		expect(await db.select().from(negociacao)).toHaveLength(0)
		const [linha] = await db.select().from(interesse).where(eq(interesse.id, pronto.id))
		expect(linha?.corretorId).toBe(ADMIN_ID)
		expect(linha?.estado).toBe('UNIDADE_ESCOLHIDA')
		expect(await corretorDoCliente(clienteId)).toBe(ADMIN_ID)
	})

	/**
	 * A ordem inversa: a negociação do corretor antigo trava o cliente e nasce (#151); o envio, que esperava o
	 * cliente, lê a fila depois da trava, vê a negociação e recusa sem gravar.
	 */
	it('a negociação primeiro: o envio espera o cliente e responde LEAD_FORA_DA_FILA', async () => {
		const { clienteId, leadId, unidadeId } = await doAntigo()

		let envio: Promise<string | null> = Promise.resolve(null)
		await db.transaction(async tx => {
			await tx.execute(sql`select id from cliente where id = ${clienteId} for update`)
			envio = codigoDe(paraSi(leadId))
			expect(await alguemEsperandoTrava()).toBe(true)
			const interesseId = crypto.randomUUID()
			await tx.execute(sql`
				insert into interesse (id, cliente_id, unidade_id, corretor_id, estado)
				values (${interesseId}, ${clienteId}, ${unidadeId}, ${OUTRO_CORRETOR}, 'CONVERTIDO')
			`)
			await tx.execute(sql`
				insert into negociacao (id, cliente_id, unidade_id, corretor_id, interesse_id, etapa)
				values (${crypto.randomUUID()}, ${clienteId}, ${unidadeId}, ${OUTRO_CORRETOR}, ${interesseId}, 'INICIADA')
			`)
		})

		expect(await envio).toBe('LEAD_FORA_DA_FILA')
		expect(await corretorDoCliente(clienteId)).toBe(OUTRO_CORRETOR)
		expect(await envios.ultimoDoLead(leadId)).toBeNull()
	})
})
