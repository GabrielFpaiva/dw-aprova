import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { RendaDeclarada } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { ObterJornada } from './ObterJornada'

describe('ObterJornada', () => {
	let testBed: TestBed
	let repository: JornadaRepository
	let obterJornada: ObterJornada

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [CLIENTE_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(JornadaRepository)
		obterJornada = testBed.resolve(ObterJornada)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCliente()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/**
	 * A identidade vem do token, e o usecase recusa quem não tem: sem isso, `clienteId` na
	 * query devolveria a jornada de qualquer CPF a quem soubesse o CPF.
	 */
	it('recusa quem chega sem token de cliente', async () => {
		const { error } = await tryCatchAsync(() => obterJornada.execute({}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('ignora clienteId mandado na entrada', async () => {
		await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))

		const { error } = await tryCatchAsync(() => obterJornada.execute({ clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('erra quando o cliente não tem jornada', async () => {
		const { error } = await tryCatchAsync(() => obterJornada.execute({}, { clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('JORNADA_NAO_ENCONTRADA')
	})

	it('devolve estado e tela de quem acabou de informar o CPF', async () => {
		await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.estado).toBe(EstadoJornada.CPF_INFORMADO)
		expect(out.telaAtual).toBe(TelaId.ANALISANDO)
		expect(out.tipoRenda).toBeNull()
		expect(out.documentosEnviados).toBe(0)
		// sem renda declarada, a entrada ainda não pede nada
		expect(out.documentosExigidos).toBe(0)
	})

	const comRenda = async (tipo: TipoRenda) => {
		const clientes = testBed.resolve<ClienteRepository>(ClienteRepository)
		const cliente = await clientes.findById(CLIENTE_ID)
		if (!cliente) throw new Error('cliente do cenário não semeado')
		cliente.declararRenda(RendaDeclarada.criar({ tipo }))
		await clientes.save(cliente)
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.rendaInformada(tipo)
		return jornada
	}

	// frente 4: o informal ainda manda o comprovante e envia para a análise, na 05C → 05E → 05F
	it('o informal: documentosExigidos 0, e segue na 05C ao escolher a renda', async () => {
		await repository.save(await comRenda(TipoRenda.INFORMAL))

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.tipoRenda).toBe(TipoRenda.INFORMAL)
		expect(out.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(out.documentosExigidos).toBe(0)
		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_CLT)
	})

	it('o formal: documentosExigidos 2, e com 1 continua na lista de contracheques', async () => {
		const jornada = await comRenda(TipoRenda.FORMAL)
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.documentosExigidos).toBe(2)
		expect(out.documentosEnviados).toBe(1)
		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_CLT)
	})

	/**
	 * Task 85 (reunião de 08/10): com a pré-aprovação em análise, o app leva o cliente a explorar os
	 * imóveis, e o `estado` diz o que mostrar como aviso. Antes, a tela era a 05G, sem saída.
	 */
	/**
	 * Review da #217 (Codex, P2) mandava explorar com os dois contracheques, porque ninguém chamava
	 * `enviarParaAnalise()`. Desde a frente 4 o app manda para a análise (`POST /jornada/analise`) depois do
	 * comprovante: a jornada segue na 05C, e o app acha o sub-passo pelos campos do GET /jornada.
	 */
	it('com os dois contracheques enviados, segue na 05C, com o estado e a contagem', async () => {
		const jornada = await comRenda(TipoRenda.FORMAL)
		jornada.registrarDocumentoDeRenda()
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(out.documentosEnviados).toBe(2)
		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_CLT)
	})

	it('com a pré-aprovação em análise, manda explorar e diz o estado para o aviso', async () => {
		await repository.save(
			Jornada.restore({
				id: '5b6c7d8e-9f01-4a23-b456-789abcdef012',
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 2,
			}),
		)

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.estado).toBe(EstadoJornada.EM_ANALISE)
		expect(out.telaAtual).toBe(TelaId.EXPLORAR)
	})
})
