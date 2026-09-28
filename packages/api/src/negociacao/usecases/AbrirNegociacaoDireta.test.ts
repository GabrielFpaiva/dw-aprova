import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { RegistrarInteresseDoCorretor } from '@interesse/usecases'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import { AbrirNegociacaoDireta } from './AbrirNegociacaoDireta'
import { IniciarNegociacao } from './IniciarNegociacao'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outro = { usuario: { id: OUTRO, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }

/** 28/09: o corretor abre a negociação direto do cliente, escolhendo a unidade num passo só. */
describe('AbrirNegociacaoDireta', () => {
	let negociacoes: MockNegociacaoRepository
	let interesses: MockInteresseRepository
	let unidades: MockUnidadeRepository
	let clientes: MockClienteRepository
	let clienteId: string
	let unidadeId: string

	const usecase = () =>
		new AbrirNegociacaoDireta(
			clientes,
			interesses,
			new RegistrarInteresseDoCorretor(interesses, clientes, unidades),
			new IniciarNegociacao(negociacoes, interesses, unidades),
		)

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		negociacoes = new MockNegociacaoRepository()
		interesses = new MockInteresseRepository()
		unidades = new MockUnidadeRepository()
		clientes = new MockClienteRepository()

		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR })
		await clientes.save(cliente)
		clienteId = cliente.id.value

		const unidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(unidade)
		unidadeId = unidade.id.value
	})

	it('sem interesse: registra, escolhe a unidade e abre a negociação', async () => {
		const { id } = await usecase().execute({ clienteId, unidadeId }, corretor)

		const negociacao = await negociacoes.findById(id)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		const interesse = await interesses.findById(negociacao?.interesseId?.value ?? '')
		expect(interesse?.estado).toBe(EstadoInteresse.CONVERTIDO)
		expect((await eventosDe('abrir_negociacao_direta'))[0]).toMatchObject({
			entidade: 'interesse',
			clienteId,
			dados: { unidadeId, estado: EstadoInteresse.UNIDADE_ESCOLHIDA },
		})
		expect(await eventosDe('registrar_interesse_do_corretor')).toHaveLength(1)
		expect(await eventosDe('iniciar_negociacao')).toHaveLength(1)
	})

	it('com interesse vivo naquela unidade, reaproveita ele (sem passar por contato e visita)', async () => {
		const existente = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR })
		await interesses.save(existente)

		await usecase().execute({ clienteId, unidadeId }, corretor)

		expect((await interesses.findById(existente.id.value))?.estado).toBe(EstadoInteresse.CONVERTIDO)
		expect(await eventosDe('registrar_interesse_do_corretor')).toHaveLength(0)
	})

	it('cliente de outra carteira é como se não existisse', async () => {
		const { error } = await tryCatchAsync(() => usecase().execute({ clienteId, unidadeId }, outro))

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('unidade fora do estoque é recusada e nada fica pela metade', async () => {
		const unidade = await unidades.findById(unidadeId)
		unidade?.entrarEmNegociacao()
		if (unidade) await unidades.save(unidade)

		const { error } = await tryCatchAsync(() => usecase().execute({ clienteId, unidadeId }, corretor))

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
		expect(await negociacoes.findAtivaDoCliente(clienteId)).toBeNull()
	})

	it('só o corretor abre', async () => {
		const { error } = await tryCatchAsync(() => usecase().execute({ clienteId, unidadeId }, dono))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})
