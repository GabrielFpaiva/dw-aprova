import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { Jornada } from '@jornada/entities'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import {
	ADMIN_ID,
	BUREAU_NAO_CONFIGURADO_REGISTRY,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	TABELAS,
	truncar,
} from '@test/support'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasExternas, rotasInternas } from './index'

const CPF = '52998224725'

const corretor: AuthenticatedUser = { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR }
const outroCorretor: AuthenticatedUser = { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR }
const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE }

/**
 * O contrato do `POST /leads/cadastro` (o "Novo lead" da B01), com o Router e o usecase reais sobre os
 * repositórios Mock. O 201 grava o evento de auditoria no banco local, como o `POST /clientes`.
 */
describe('lead · POST /leads/cadastro', () => {
	let app: Hono<HonoEnv>
	let usuarioAtual: AuthenticatedUser | undefined
	let existenteId: string
	let clientes: ClienteRepository
	let leads: LeadRepository

	beforeAll(async () => {
		for (const registry of [
			CLIENTE_REGISTRY,
			EQUIPE_REGISTRY,
			JORNADA_REGISTRY,
			LEAD_REGISTRY,
			CREDITO_REGISTRY,
			NEGOCIACAO_REGISTRY,
			BUREAU_NAO_CONFIGURADO_REGISTRY,
		])
			registerAll(container, registry.mock)

		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		clientes = container.resolve(ClienteRepository as any) as ClienteRepository
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		leads = container.resolve(LeadRepository as any) as LeadRepository
		const existente = Cliente.create({ cpf: CPF, corretorId: CORRETOR_ID, origem: 'HUB' })
		await clientes.save(existente)
		existenteId = existente.id.value

		app = new Hono<HonoEnv>()
		app.use('*', async (c, next) => {
			if (usuarioAtual) c.set('usuario', usuarioAtual)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	beforeEach(async () => {
		await truncar(TABELAS)
	})

	afterAll(async () => {
		container.clearInstances()
		await truncar(TABELAS)
	})

	const cadastrar = async (quem: AuthenticatedUser, extra: Record<string, unknown> = {}) => {
		usuarioAtual = quem
		const resposta = await app.request('/leads/cadastro', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				nome: 'Marcos Vieira',
				cpf: CPF,
				telefone: '83998765432',
				consentimento: true,
				primeiroImovel: true,
				...extra,
			}),
		})
		return { status: resposta.status, body: await resposta.json() }
	}

	it('201 com o cliente e o lead, na carteira de quem cadastra', async () => {
		const resposta = await cadastrar(corretor, { cpf: '39053344705' })

		expect(resposta.status).toBe(201)
		const { clienteId, leadId, credito } = resposta.body as {
			clienteId: string
			leadId: string
			credito: null
		}
		// sem bureau configurado, sem análise: a liberação manual é o caminho
		expect(credito).toBeNull()
		expect((await clientes.findById(clienteId))?.corretorId?.value).toBe(CORRETOR_ID)
		expect((await leads.findByClienteId(clienteId))?.id.value).toBe(leadId)
	})

	it('CPF da própria carteira: 409 com o id, para a tela abrir o cliente', async () => {
		expect(await cadastrar(corretor)).toEqual({
			status: 409,
			body: { error: 'CLIENTE_JA_CADASTRADO', clienteId: existenteId },
		})
	})

	it('CPF da carteira de outro corretor: 409 só com o código', async () => {
		expect(await cadastrar(outroCorretor)).toEqual({
			status: 409,
			body: { error: 'CLIENTE_FORA_DA_CARTEIRA' },
		})
	})

	/** Task 58: o "Novo lead" não pede mais a autorização da consulta; o site de antes ainda a manda. */
	it('com ou sem o consentimento: 201, e o credito sempre null', async () => {
		const sem = await cadastrar(corretor, { cpf: '98765432100', consentimento: undefined })
		const com = await cadastrar(corretor, { cpf: '24681357928' })

		for (const resposta of [sem, com]) {
			expect(resposta.status).toBe(201)
			expect((resposta.body as { credito: unknown }).credito).toBeNull()
		}
	})

	it('telefone sem DDD: 400', async () => {
		expect((await cadastrar(corretor, { cpf: '39053344705', telefone: '98765432' })).status).toBe(400)
	})

	/** Task 60: o Gerente cadastra, e o lead espera na fila dele, com o cliente sem corretor. */
	it('o Gerente: 201, e o cliente fica sem corretor', async () => {
		const resposta = await cadastrar(gerente, { cpf: '11144477735' })

		expect(resposta.status).toBe(201)
		const { clienteId } = resposta.body as { clienteId: string }
		expect((await clientes.findById(clienteId))?.corretorId).toBeNull()
	})

	it('o correspondente: 403', async () => {
		const correspondente: AuthenticatedUser = { id: 'c', email: 'c@dw.com', papel: Papel.CORRESPONDENTE }
		expect((await cadastrar(correspondente, { cpf: '39053344705' })).status).toBe(403)
	})

	/**
	 * Review da #177: o `AbrirLead` recusa o cliente cuja jornada não está bloqueada (o do app que já
	 * seguiu, desde a task 58). O código tem de sair como 409 com o nome, que a tela lê, e não 500.
	 */
	it('POST /leads de cliente do app que já seguiu: 409 JORNADA_NAO_BLOQUEADA', async () => {
		const doApp = Cliente.create({ cpf: '12345678909', corretorId: CORRETOR_ID })
		await clientes.save(doApp)
		const jornada = Jornada.create({ clienteId: doApp.id.value })
		jornada.liberadaSemConsulta()
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		await (container.resolve(JornadaRepository as any) as JornadaRepository).save(jornada)

		usuarioAtual = corretor
		const resposta = await app.request('/leads', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ clienteId: doApp.id.value }),
		})

		expect({ status: resposta.status, body: await resposta.json() }).toEqual({
			status: 409,
			body: { error: 'JORNADA_NAO_BLOQUEADA' },
		})
	})

	/** O "Tentar de novo" da B02 saiu com a task 58: a rota não existe mais. */
	it('POST /leads/:id/credito: 404', async () => {
		const { body } = await cadastrar(corretor, { cpf: '71428793860' })
		usuarioAtual = corretor
		const resposta = await app.request(`/leads/${(body as { leadId: string }).leadId}/credito`, {
			method: 'POST',
		})
		expect(resposta.status).toBe(404)
	})

	/**
	 * A liberação do lead cuja jornada ficou em `CPF_INFORMADO` (review da #158; task 58): nenhuma
	 * consulta vai responder, e a liberação manual, com motivo, é aceita sem esperar.
	 */
	it('a liberação do lead com a jornada em CPF_INFORMADO é aceita', async () => {
		const { body } = await cadastrar(corretor, { cpf: '15350946056' })
		const { clienteId, leadId } = body as { clienteId: string; leadId: string }
		const jornada = Jornada.create({ clienteId })
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		await (container.resolve(JornadaRepository as any) as JornadaRepository).save(jornada)

		usuarioAtual = corretor
		const resposta = await app.request(`/leads/${leadId}/liberacao`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ motivo: 'Sem consulta de crédito' }),
		})

		expect({ status: resposta.status, body: await resposta.json() }).toEqual({
			status: 200,
			body: { estado: 'RECUPERADO' },
		})
	})

	/** Review da #183: sem jornada não há o que liberar. O código sai como 409 com o nome, e não 500. */
	it('a liberação do lead de cliente sem jornada: 409 NADA_A_LIBERAR', async () => {
		const { body } = await cadastrar(corretor, { cpf: '28671845095' })

		usuarioAtual = corretor
		const resposta = await app.request(`/leads/${(body as { leadId: string }).leadId}/liberacao`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ motivo: 'Cliente pediu para seguir' }),
		})

		expect({ status: resposta.status, body: await resposta.json() }).toEqual({
			status: 409,
			body: { error: 'NADA_A_LIBERAR' },
		})
	})
})

/**
 * O `POST /leads/captura` (task 60), a porta da página de captura (task 61): pública, sem sessão, com o
 * limite por origem da rota. Router e usecase reais sobre os repositórios Mock.
 */
describe('lead · POST /leads/captura', () => {
	let app: Hono<HonoEnv>

	beforeAll(() => {
		for (const registry of [CLIENTE_REGISTRY, EQUIPE_REGISTRY, LEAD_REGISTRY])
			registerAll(container, registry.mock)
		app = new Hono<HonoEnv>()
		rotasExternas(createRouter(app))
	})

	beforeEach(async () => {
		await truncar(TABELAS)
	})

	afterAll(async () => {
		container.clearInstances()
		await truncar(TABELAS)
	})

	const capturar = async (corpo: Record<string, unknown>, ip = '203.0.113.7') => {
		const resposta = await app.request('/leads/captura', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
			body: JSON.stringify(corpo),
		})
		return { status: resposta.status, body: await resposta.json() }
	}

	it('sem sessão: 201 com o recebido, e só ele', async () => {
		expect(await capturar({ nome: 'Carla Mendes', telefone: '83998765432', origem: 'INSTAGRAM' })).toEqual({
			status: 201,
			body: { recebido: true },
		})
	})

	it('sem nome ou com telefone sem DDD: 400', async () => {
		expect((await capturar({ telefone: '83998765432' })).status).toBe(400)
		expect((await capturar({ nome: 'Carla Mendes', telefone: '98765432' })).status).toBe(400)
	})

	it('a mesma origem martelando esbarra no limite: 429', async () => {
		const respostas = []
		for (let i = 0; i < 12; i++)
			respostas.push(
				(await capturar({ nome: 'Carla Mendes', telefone: '83998765432' }, '198.51.100.9')).status,
			)
		expect(respostas).toContain(429)
	})
})

/**
 * As rotas da triagem (task 62), com o Router e os usecases reais sobre os repositórios Mock: os códigos
 * que a A02 e a C01 tratam.
 */
describe('lead · triagem', () => {
	let app: Hono<HonoEnv>
	let usuarioAtual: AuthenticatedUser | undefined
	let leads: LeadRepository
	let leadId: string
	let capturados = 0
	const correspondente: AuthenticatedUser = {
		id: CORRESPONDENTE_ID,
		email: 'correspondente@dw.com',
		papel: Papel.CORRESPONDENTE,
	}

	beforeAll(async () => {
		for (const registry of [CLIENTE_REGISTRY, EQUIPE_REGISTRY, LEAD_REGISTRY])
			registerAll(container, registry.mock)
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		leads = container.resolve(LeadRepository as any) as LeadRepository
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		const usuarios = container.resolve(UsuarioRepository as any) as UsuarioRepository
		await usuarios.insert(
			Usuario.create({
				id: CORRESPONDENTE_ID,
				nome: 'Rodrigo Caldas',
				email: 'correspondente@dw.com',
				papel: Papel.CORRESPONDENTE,
			}),
		)
		app = new Hono<HonoEnv>()
		app.use('*', async (c, next) => {
			if (usuarioAtual) c.set('usuario', usuarioAtual)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	beforeEach(async () => {
		await truncar(TABELAS)
		// o mock sobrevive ao truncar: um telefone por teste, senão a captura devolve o lead do anterior
		const lead = Lead.capturar({
			nome: 'Ana Souza',
			telefone: `83999${String(++capturados).padStart(6, '0')}`,
		})
		leadId = (await leads.capturar(lead)).id.value
	})

	afterAll(async () => {
		container.clearInstances()
		await truncar(TABELAS)
	})

	const chamar = async (quem: AuthenticatedUser, method: string, caminho: string, corpo?: unknown) => {
		usuarioAtual = quem
		const resposta = await app.request(caminho, {
			method,
			headers: { 'Content-Type': 'application/json' },
			body: corpo === undefined ? undefined : JSON.stringify(corpo),
		})
		return { status: resposta.status, body: await resposta.json() }
	}

	it('PUT /leads/:id/triagem: 200 com a triagem; OUTRO sem descrição, 422', async () => {
		const ok = await chamar(gerente, 'PUT', `/leads/${leadId}/triagem`, { triagem: 'NOME_LIMPO' })
		expect(ok).toMatchObject({ status: 200, body: { triagem: 'NOME_LIMPO', triagemDescricao: null } })

		const semDescricao = await chamar(gerente, 'PUT', `/leads/${leadId}/triagem`, { triagem: 'OUTRO' })
		expect(semDescricao).toEqual({ status: 422, body: { error: 'DESCRICAO_OBRIGATORIA' } })
	})

	it('o correspondente: 404 sem a delegação, 200 com ela', async () => {
		const antes = await chamar(correspondente, 'PUT', `/leads/${leadId}/triagem`, { triagem: 'NOME_SUJO' })
		expect(antes).toEqual({ status: 404, body: { error: 'LEAD_NAO_ENCONTRADO' } })

		const delegada = await chamar(gerente, 'PUT', `/leads/${leadId}/triagem/delegacao`, {
			correspondenteId: CORRESPONDENTE_ID,
		})
		expect(delegada).toMatchObject({ status: 200, body: { correspondente: 'Rodrigo Caldas' } })

		const depois = await chamar(correspondente, 'PUT', `/leads/${leadId}/triagem`, { triagem: 'NOME_SUJO' })
		expect(depois.status).toBe(200)
	})

	it('delegar a quem não é correspondente: 422', async () => {
		const resposta = await chamar(gerente, 'PUT', `/leads/${leadId}/triagem/delegacao`, {
			correspondenteId: CORRETOR_ID,
		})
		expect(resposta).toEqual({ status: 422, body: { error: 'CORRESPONDENTE_INVALIDO' } })
	})

	it('DELETE da delegação: 200 e, de novo, 409 TRIAGEM_NAO_DELEGADA', async () => {
		await chamar(gerente, 'PUT', `/leads/${leadId}/triagem/delegacao`, {
			correspondenteId: CORRESPONDENTE_ID,
		})
		const primeira = await chamar(gerente, 'DELETE', `/leads/${leadId}/triagem/delegacao`)
		expect(primeira).toEqual({ status: 200, body: { correspondenteId: CORRESPONDENTE_ID } })
		const segunda = await chamar(gerente, 'DELETE', `/leads/${leadId}/triagem/delegacao`)
		expect(segunda).toEqual({ status: 409, body: { error: 'TRIAGEM_NAO_DELEGADA' } })
	})

	it('o lead que saiu da fila: delegar é 409 LEAD_FORA_DA_FILA; retomar ainda vale', async () => {
		await chamar(gerente, 'PUT', `/leads/${leadId}/triagem/delegacao`, {
			correspondenteId: CORRESPONDENTE_ID,
		})
		const lead = await leads.findByIdNoEscopo(leadId)
		lead?.encerrarSemPossibilidade()
		if (lead) await leads.save(lead)

		const delegar = await chamar(gerente, 'PUT', `/leads/${leadId}/triagem/delegacao`, {
			correspondenteId: CORRESPONDENTE_ID,
		})
		expect(delegar).toEqual({ status: 409, body: { error: 'LEAD_FORA_DA_FILA' } })
		const triar = await chamar(correspondente, 'PUT', `/leads/${leadId}/triagem`, { triagem: 'NOME_SUJO' })
		expect(triar).toEqual({ status: 409, body: { error: 'LEAD_FORA_DA_FILA' } })
		const retomar = await chamar(gerente, 'DELETE', `/leads/${leadId}/triagem/delegacao`)
		expect(retomar.status).toBe(200)
	})

	it('o corretor não tria: 403', async () => {
		const resposta = await chamar(corretor, 'PUT', `/leads/${leadId}/triagem`, { triagem: 'NOME_LIMPO' })
		expect(resposta.status).toBe(403)
	})
})
