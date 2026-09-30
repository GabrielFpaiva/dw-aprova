import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { TETO_DE_TENTATIVAS } from '@credito/regras'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { Jornada } from '@jornada/entities'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { consultaSerasa } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRETOR_ID,
	eventosDe,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { AbrirLead } from './AbrirLead'

const CPF_A = '52998224725'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'corretor@dwimoveisjp.com.br', papel },
})

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/** Um CPF válido a mais, para o cliente do cadastro manual. */
const CPF_MANUAL = '11144477735'
const CPF_MANUAL_2 = '39053344705'

describe('AbrirLead', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let jornadas: JornadaRepository
	let abrirLead: AbrirLead
	let clienteId: string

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
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		jornadas = testBed.resolve(JornadaRepository)
		abrirLead = testBed.resolve(AbrirLead)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await clientes.save(cliente)
		clienteId = cliente.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const jornadaBloqueada = async () => {
		const jornada = Jornada.create({ clienteId })
		jornada.serasaBloqueou()
		await jornadas.save(jornada)
	}

	it('abre o lead em NOVO para quem foi bloqueado', async () => {
		await jornadaBloqueada()

		const { leadId } = await abrirLead.execute({ clienteId }, como(Papel.CORRETOR))

		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
	})

	it('deixa o evento de auditoria no cliente do lead', async () => {
		await jornadaBloqueada()

		const { leadId } = await abrirLead.execute({ clienteId }, como(Papel.CORRETOR))

		const [evento] = await eventosDe('abrir_lead')
		expect(evento).toMatchObject({
			entidade: 'lead',
			entidadeId: leadId,
			clienteId,
			dados: { estado: EstadoLead.NOVO },
		})
	})

	it('recusa cliente que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			abrirLead.execute({ clienteId: '00000000-0000-4000-8000-000000000000' }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('recusa quem não está bloqueado', async () => {
		const jornada = Jornada.create({ clienteId })
		jornada.serasaLiberou()
		await jornadas.save(jornada)

		const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.CORRETOR)))

		expect((error as BaseError).code).toBe('JORNADA_NAO_BLOQUEADA')
	})

	it('recusa cliente que nem começou a jornada', async () => {
		const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.CORRETOR)))

		expect((error as BaseError).code).toBe('JORNADA_NAO_BLOQUEADA')
	})

	/**
	 * O cadastro manual do Hub (A14) não passa pelo app, então não tem jornada — e o lead é o que o
	 * acompanha no funil comercial. Decisão de 22/09, junto com a A14.3 · "Abrir um lead".
	 */
	it('abre o lead de quem foi cadastrado no Hub, que não tem jornada', async () => {
		const manual = Cliente.create({ cpf: CPF_MANUAL, corretorId: CORRETOR_ID, origem: 'HUB' })
		await clientes.save(manual)

		const { leadId } = await abrirLead.execute({ clienteId: manual.id.value }, como(Papel.CORRETOR))

		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
	})

	it('cadastrado no Hub que já começou a jornada segue a regra do app', async () => {
		const manual = Cliente.create({ cpf: CPF_MANUAL, corretorId: CORRETOR_ID, origem: 'HUB' })
		await clientes.save(manual)
		const jornada = Jornada.create({ clienteId: manual.id.value })
		jornada.serasaLiberou()
		await jornadas.save(jornada)

		const { error } = await tryCatchAsync(() =>
			abrirLead.execute({ clienteId: manual.id.value }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('JORNADA_NAO_BLOQUEADA')
	})

	/**
	 * O cliente do Hub cuja consulta ficou sem resposta: a jornada nasce em `CPF_INFORMADO` e a
	 * `FALHOU` fica pendente. Esgotado o teto, a rotina desiste, e o lead é o que resta ao corretor.
	 */
	const hubComConsultaPendente = async (tentativas: number, cpf = CPF_MANUAL) => {
		const manual = Cliente.create({ cpf, corretorId: CORRETOR_ID, origem: 'HUB' })
		await clientes.save(manual)
		await jornadas.save(Jornada.create({ clienteId: manual.id.value }))
		// `FALHOU` não tem janela: o CHECK e o `restore` exigem `valida_ate = consultada_em`.
		const em = new Date()
		await db.insert(consultaSerasa).values({
			id: randomUUID(),
			cpf,
			resultado: 'FALHOU',
			consultadaEm: em,
			validaAte: em,
			autorId: CORRETOR_ID,
			consentimento: true,
			tentativas,
			erro: 'BUREAU_INDISPONIVEL',
		})
		return manual.id.value
	}

	/**
	 * Task 58: o Serasa saiu do fluxo, e a reconsulta não vem mais. O cliente do Hub que ficou em
	 * `CPF_INFORMADO` antes disso ganha o lead na hora, com a consulta esgotada ou não.
	 */
	it('abre o lead do cadastrado no Hub parado em CPF_INFORMADO, com a consulta esgotada ou não', async () => {
		const esgotada = await hubComConsultaPendente(TETO_DE_TENTATIVAS)
		const dentroDoTeto = await hubComConsultaPendente(1, CPF_MANUAL_2)

		for (const clienteId of [esgotada, dentroDoTeto]) {
			const { leadId } = await abrirLead.execute({ clienteId }, como(Papel.CORRETOR))
			expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
		}
	})

	it('recusa abrir o segundo lead para o mesmo cliente', async () => {
		await jornadaBloqueada()
		await abrirLead.execute({ clienteId }, como(Papel.CORRETOR))

		const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.CORRETOR)))

		expect((error as BaseError).code).toBe('LEAD_JA_ABERTO')
	})

	it('abre o lead da própria carteira', async () => {
		await jornadaBloqueada()

		const { leadId } = await abrirLead.execute({ clienteId }, como(Papel.CORRETOR))

		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
	})

	it('o corretor não abre lead em carteira alheia, e o erro não revela que o cliente existe', async () => {
		await jornadaBloqueada()

		const { error } = await tryCatchAsync(() =>
			abrirLead.execute({ clienteId }, como(Papel.CORRETOR, OUTRO_CORRETOR)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
		expect(await leads.findByClienteId(clienteId)).toBeNull()
	})

	/**
	 * Mesma corrida do `IdentificarCliente`: duas chamadas checam, nenhuma acha, e a segunda
	 * insere depois. A primeira checagem é forçada a mentir — é o que a chamada perdedora
	 * enxerga — e o que se testa é a recuperação: LEAD_JA_ABERTO em vez de 23505.
	 */
	it('recusa com LEAD_JA_ABERTO quando o lead nasce entre a checagem e a inserção', async () => {
		await jornadaBloqueada()
		await abrirLead.execute({ clienteId }, como(Papel.CORRETOR))

		const original = leads.findByClienteId.bind(leads)
		let primeiraChecagem = true
		leads.findByClienteId = async (id, tx) => {
			if (primeiraChecagem) {
				primeiraChecagem = false
				return null
			}
			return original(id, tx)
		}

		try {
			const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.CORRETOR)))

			expect((error as BaseError).code).toBe('LEAD_JA_ABERTO')
		} finally {
			leads.findByClienteId = original
		}

		expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
	})

	it('o correspondente não abre lead', async () => {
		await jornadaBloqueada()

		const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.CORRESPONDENTE)))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
	it('o Gerente não abre lead', async () => {
		await jornadaBloqueada()

		expect(await erroDe(abrirLead.execute({ clienteId }, gerente))).toMatchObject({
			code: 'NAO_AUTORIZADO',
		})
	})
})
