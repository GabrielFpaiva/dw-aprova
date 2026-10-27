import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { AbrirNegociacaoDireta, IniciarNegociacao } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, interesse, lead, negociacao, usuario, visita } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarLeadDaCaptura,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { eq, sql } from 'drizzle-orm'
import { AceitarLead } from './AceitarLead'
import { EncerrarSemPossibilidade } from './EncerrarSemPossibilidade'
import { EnviarLead } from './EnviarLead'
import { RegistrarContato } from './RegistrarContato'

const AGORA = new Date('2026-09-30T14:00:00.000Z')

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
/** O corretor novo, que aceita o envio. */
const novo: AuthenticatedUser = {
	id: CORRETOR_ID,
	email: 'corretor@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}
/** O corretor antigo, que tinha o cliente e age enquanto o aceite corre. */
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

/** Espera o banco relatar uma sessão bloqueada por outra (o molde do `EnvioDoLead.test`). */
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

let sequencia = 300_000_000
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
 * O aceite que confirma primeiro × o que o corretor antigo faz ao mesmo tempo (review da #189). O aceite roda
 * numa transação aberta de fora; a ação do corretor antigo começa no meio, lê antes do commit e espera uma
 * trava. Sem reler o alcance depois da trava, ela seguia com o que leu antes de esperar.
 */
describe('AceitarLead · corridas com o corretor antigo (review da #189)', () => {
	let testBed: TestBed
	let enviar: EnviarLead
	let aceitar: AceitarLead
	let iniciar: IniciarNegociacao
	let abrirDireta: AbrirNegociacaoDireta
	let registrarContato: RegistrarContato
	let encerrar: EncerrarSemPossibilidade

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
		aceitar = testBed.resolve(AceitarLead)
		iniciar = testBed.resolve(IniciarNegociacao)
		abrirDireta = testBed.resolve(AbrirNegociacaoDireta)
		registrarContato = testBed.resolve(RegistrarContato)
		encerrar = testBed.resolve(EncerrarSemPossibilidade)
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

	/** O cliente do corretor antigo, com lead na fila, uma unidade à venda e o envio ao corretor novo. */
	const redistribuido = async () => {
		const c = await criarCliente({ cpf: cpfValido(), corretorId: OUTRO_CORRETOR })
		const l = await criarLead({ clienteId: c.id, estado: 'CONTATO_PENDENTE' })
		const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
		const { envioId } = await enviar.execute({ id: l.id, corretorId: CORRETOR_ID }, como(gerente))
		return { clienteId: c.id, leadId: l.id, unidadeId, envioId }
	}

	/** Aceita dentro da transação de fora e roda `acao` no meio; devolve o código da ação. */
	const comAceiteNoMeio = async (envioId: string, acao: () => Promise<unknown>) => {
		let resultado: Promise<string | null> = Promise.resolve(null)
		await db.transaction(async tx => {
			await aceitar.execute({ id: envioId }, como(novo, tx))
			resultado = codigoDe(acao())
			expect(await alguemEsperandoTrava()).toBe(true)
		})
		return resultado
	}

	it('IniciarNegociacao do corretor antigo, esperando o cliente, relê o interesse e não abre', async () => {
		const { clienteId, unidadeId, envioId } = await redistribuido()
		const pronto = await criarInteresse({
			clienteId,
			unidadeId,
			corretorId: OUTRO_CORRETOR,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		const codigo = await comAceiteNoMeio(envioId, () =>
			iniciar.execute({ interesseId: pronto.id }, como(antigo)),
		)

		expect(codigo).toBe('INTERESSE_NAO_ENCONTRADO')
		expect(await db.select().from(negociacao)).toHaveLength(0)
		const [linha] = await db.select().from(interesse).where(eq(interesse.id, pronto.id))
		expect(linha?.corretorId).toBe(CORRETOR_ID)
		expect(linha?.estado).toBe('UNIDADE_ESCOLHIDA')
	})

	it('AbrirNegociacaoDireta do corretor antigo, esperando o cliente, relê o cliente e não abre', async () => {
		const { clienteId, unidadeId, envioId } = await redistribuido()
		// com o interesse vivo naquela unidade o usecase não passa pelo `RegistrarInteresseDoCorretor`, que relê o cliente
		await criarInteresse({ clienteId, unidadeId, corretorId: OUTRO_CORRETOR, estado: 'CONTATO_REALIZADO' })

		const codigo = await comAceiteNoMeio(envioId, () =>
			abrirDireta.execute({ clienteId, unidadeId }, como(antigo)),
		)

		expect(codigo).toBe('CLIENTE_NAO_ENCONTRADO')
		expect(await db.select().from(negociacao)).toHaveLength(0)
		expect((await db.select().from(cliente).where(eq(cliente.id, clienteId)))[0]?.corretorId).toBe(
			CORRETOR_ID,
		)
	})

	it('RegistrarContato do corretor antigo, esperando o lead, relê a carteira e responde 404', async () => {
		const { leadId, envioId } = await redistribuido()

		const codigo = await comAceiteNoMeio(envioId, () =>
			registrarContato.execute({ id: leadId, estado: EstadoLead.CONTATO_REALIZADO }, como(antigo)),
		)

		expect(codigo).toBe('LEAD_NAO_ENCONTRADO')
		expect((await db.select().from(lead).where(eq(lead.id, leadId)))[0]?.estado).toBe('CONTATO_PENDENTE')
	})

	it('Encerrar do corretor antigo, esperando o lead, relê a carteira e responde 404', async () => {
		const { leadId, envioId } = await redistribuido()

		const codigo = await comAceiteNoMeio(envioId, () => encerrar.execute({ id: leadId }, como(antigo)))

		expect(codigo).toBe('LEAD_NAO_ENCONTRADO')
		expect((await db.select().from(lead).where(eq(lead.id, leadId)))[0]?.estado).toBe('CONTATO_PENDENTE')
	})

	/**
	 * O "Agendar visita" do corretor antigo trava o interesse e insere a visita, cuja FK de `cliente_id` pede
	 * `KEY SHARE` na linha do cliente. O aceite travava o cliente com `FOR UPDATE` e depois atualizava o
	 * interesse: ciclo, e o Postgres derrubava um dos dois (40P01). Com `FOR NO KEY UPDATE` a visita entra,
	 * e o aceite, que esperava o interesse, a leva ao corretor novo.
	 */
	it('Agendar visita do corretor antigo × aceite: sem deadlock, e a visita vai ao corretor novo', async () => {
		const { clienteId, unidadeId, envioId } = await redistribuido()
		const vivo = await criarInteresse({
			clienteId,
			unidadeId,
			corretorId: OUTRO_CORRETOR,
			estado: 'CONTATO_REALIZADO',
		})
		const visitaId = crypto.randomUUID()

		let aceite: Promise<string | null> = Promise.resolve(null)
		await db.transaction(async tx => {
			// o molde do `AgendarVisita`: o interesse travado, e só depois a visita
			await tx.execute(sql`select id from interesse where id = ${vivo.id} for update`)
			aceite = codigoDe(aceitar.execute({ id: envioId }, como(novo)))
			expect(await alguemEsperandoTrava()).toBe(true)
			await tx.execute(sql`
				insert into visita (id, interesse_id, cliente_id, unidade_id, corretor_id, inicio_em, fim_em, local)
				values (${visitaId}, ${vivo.id}, ${clienteId}, ${unidadeId}, ${OUTRO_CORRETOR},
					${new Date('2026-10-02T13:00:00Z').toISOString()}::timestamptz,
					${new Date('2026-10-02T14:00:00Z').toISOString()}::timestamptz, 'Stand')
			`)
		})

		expect(await aceite).toBeNull()
		expect((await db.select().from(visita).where(eq(visita.id, visitaId)))[0]?.corretorId).toBe(CORRETOR_ID)
		expect((await db.select().from(interesse).where(eq(interesse.id, vivo.id)))[0]?.corretorId).toBe(
			CORRETOR_ID,
		)
	})
})

describe('AceitarLead · só corretor (review da #189)', () => {
	let testBed: TestBed
	let enviar: EnviarLead
	let aceitar: AceitarLead

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
			],
			tables: TABELAS,
		})
		enviar = testBed.resolve(EnviarLead)
		aceitar = testBed.resolve(AceitarLead)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('quem deixou de ser corretor (o token ainda diz CORRETOR) não aceita', async () => {
		const capturado = await criarLeadDaCaptura()
		const { envioId } = await enviar.execute({ id: capturado.id, corretorId: CORRETOR_ID }, como(gerente))
		await db.update(usuario).set({ papel: 'CORRESPONDENTE' }).where(eq(usuario.id, CORRETOR_ID))

		expect(await codigoDe(aceitar.execute({ id: envioId }, como(novo)))).toBe('ENVIO_NAO_ENCONTRADO')
		expect((await db.select().from(lead).where(eq(lead.id, capturado.id)))[0]?.responsavelId).toBeNull()
	})

	it('o banco recusa responsável do lead da captura que não é corretor ativo', async () => {
		const capturado = await criarLeadDaCaptura()
		expect(
			await codigoDe(
				db.update(lead).set({ responsavelId: CORRESPONDENTE_ID }).where(eq(lead.id, capturado.id)),
			),
		).toBe('23514')

		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
		expect(
			await codigoDe(db.update(lead).set({ responsavelId: CORRETOR_ID }).where(eq(lead.id, capturado.id))),
		).toBe('23514')
		expect(await codigoDe(criarLeadDaCaptura({ responsavelId: CORRETOR_ID }))).toBe('23514')

		await db.update(lead).set({ responsavelId: OUTRO_CORRETOR }).where(eq(lead.id, capturado.id))
		expect((await db.select().from(lead).where(eq(lead.id, capturado.id)))[0]?.responsavelId).toBe(
			OUTRO_CORRETOR,
		)
	})
})
