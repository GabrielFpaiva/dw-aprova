import 'reflect-metadata'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import { ADMIN_ID, BUREAU_NAO_CONFIGURADO_REGISTRY, CORRETOR_ID, OUTRO_CORRETOR } from '@test/support'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasInternas } from './index'

const CPF = '52998224725'

const corretor: AuthenticatedUser = { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR }
const outroCorretor: AuthenticatedUser = { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR }
/** Hub sem admin: o Gerente vê todos os clientes e, desde 28/09, também cadastra. */
const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE }

/**
 * O contrato do 409 da A14 (fase 1C da spec `2026-09-23-hub-sem-admin-design.md`), com o Router e
 * o `CadastrarCliente` reais. Os repositórios são os Mock: o CPF repetido recusa antes de qualquer
 * transação, então nada aqui toca o banco.
 */
describe('cliente · POST /clientes com CPF já cadastrado (A14.1)', () => {
	let app: Hono<HonoEnv>
	let usuarioAtual: AuthenticatedUser | undefined
	let existenteId: string
	let clientes: ClienteRepository

	beforeAll(async () => {
		for (const registry of [
			CLIENTE_REGISTRY,
			EQUIPE_REGISTRY,
			JORNADA_REGISTRY,
			LEAD_REGISTRY,
			CREDITO_REGISTRY,
			BUREAU_NAO_CONFIGURADO_REGISTRY,
		])
			registerAll(container, registry.mock)

		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		const usuarios = container.resolve(UsuarioRepository as any) as UsuarioRepository
		for (const [id, nome] of [
			[CORRETOR_ID, 'Corretor'],
			[OUTRO_CORRETOR, 'Outro'],
		] as const)
			await usuarios.save(
				Usuario.restore({
					id,
					nome,
					email: `${nome.toLowerCase()}@dw.com`,
					papel: Papel.CORRETOR,
					codigoCorretor: null,
					ativo: true,
					disponivel: true,
				}),
			)

		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		clientes = container.resolve(ClienteRepository as any) as ClienteRepository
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

	afterAll(() => {
		container.clearInstances()
	})

	const cadastrar = async (quem: AuthenticatedUser, extra: Record<string, unknown> = {}) => {
		usuarioAtual = quem
		const resposta = await app.request('/clientes', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				nome: 'Thiago Souza',
				cpf: CPF,
				telefone: '83998765432',
				email: 'thiago@exemplo.com',
				primeiroImovel: true,
				...extra,
			}),
		})
		return { status: resposta.status, body: await resposta.json() }
	}

	it('da própria carteira: 409 com o id, para a tela abrir o cliente', async () => {
		expect(await cadastrar(corretor)).toEqual({
			status: 409,
			body: { error: 'CLIENTE_JA_CADASTRADO', clienteId: existenteId },
		})
	})

	it('da carteira de outro corretor: 409 só com o código', async () => {
		expect(await cadastrar(outroCorretor)).toEqual({
			status: 409,
			body: { error: 'CLIENTE_FORA_DA_CARTEIRA' },
		})
	})

	/** O Gerente vê todos os clientes: o CPF repetido de qualquer carteira leva o id. */
	it('o Gerente com CPF repetido: 409 com o id', async () => {
		expect(await cadastrar(gerente)).toEqual({
			status: 409,
			body: { error: 'CLIENTE_JA_CADASTRADO', clienteId: existenteId },
		})
	})

	/** Revisão de 28/09: o Gerente cadastra. Desde a task 60 o cliente espera a atribuição, sem corretor. */
	it('o Gerente cadastra: 201, com o lead, e o cliente sem corretor', async () => {
		const resposta = await cadastrar(gerente, { cpf: '39053344705' })

		expect(resposta.status).toBe(201)
		const { clienteId, leadId } = resposta.body as { clienteId: string; leadId: string }
		expect(leadId).toBeString()
		expect((await clientes.findById(clienteId))?.corretorId).toBeNull()
	})

	/**
	 * `corretorId` saiu do `CadastrarClienteInputSchema` (fase 2A, hub-sem-admin): o corretor
	 * responsável é sempre quem cadastra. Um `corretorId` estranho no corpo não erra — é só
	 * ignorado, como qualquer outra chave que o schema não declara.
	 */
	it('corretorId estranho no corpo de um corretor é ignorado: o cliente nasce na carteira de quem cadastra', async () => {
		const resposta = await cadastrar(corretor, {
			cpf: '15350946056',
			corretorId: OUTRO_CORRETOR,
		})

		expect(resposta.status).toBe(201)
		const clienteId = (resposta.body as { clienteId: string }).clienteId
		expect((await clientes.findById(clienteId))?.corretorId?.value).toBe(CORRETOR_ID)
	})
})
