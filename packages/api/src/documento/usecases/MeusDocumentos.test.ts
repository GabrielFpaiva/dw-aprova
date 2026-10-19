import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { TipoDocumento } from '@documento/enums'
import { SituacaoDoDocumentoNoApp } from '@documento/objects'
import { MockDocumentoRepository } from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockDocumentoStorage } from '@shared/storage'
import { truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { ListarMeusDocumentos } from './ListarMeusDocumentos'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

async function montar(renda: TipoRenda | null = TipoRenda.INFORMAL, comNegociacao = true) {
	await truncar(['evento_auditoria', 'notificacao'])
	const documentos = new MockDocumentoRepository()
	const negociacoes = new MockNegociacaoRepository()
	const clientes = new MockClienteRepository()
	const storage = new MockDocumentoStorage()
	await clientes.save(
		Cliente.restore({
			id: CLIENTE,
			cpf: '52998224725',
			nome: null,
			email: null,
			telefone: null,
			corretorId: CORRETOR,
			renda: renda ? { tipo: renda, valorMensalCentavos: null } : null,
		}),
	)
	const negociacao = Negociacao.criar({
		clienteId: CLIENTE,
		unidadeId: '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92',
		corretorId: CORRETOR,
		interesseId: '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d',
		correspondenteId: null,
	})
	if (comNegociacao) await negociacoes.save(negociacao)
	return { documentos, negociacoes, clientes, storage, negociacaoId: negociacao.id.value }
}

describe('GET /meus-documentos', () => {
	let m: Awaited<ReturnType<typeof montar>>
	beforeEach(async () => {
		m = await montar()
	})
	const listar = (ctx: { clienteId?: string } = { clienteId: CLIENTE }) =>
		new ListarMeusDocumentos(m.documentos, m.negociacoes, m.clientes).execute({}, ctx)

	it('a vaga do extrato da negociação ativa', async () => {
		expect(await listar()).toEqual({
			itens: [
				{
					tipo: TipoDocumento.EXTRATO_BANCARIO,
					situacao: SituacaoDoDocumentoNoApp.FALTA,
					documentoId: null,
					enviaPeloApp: true,
				},
			],
		})
	})

	it('renda não declarada: a lista vazia, sem erro', async () => {
		m = await montar(null)
		expect(await listar()).toEqual({ itens: [] })
	})

	it('sem negociação ativa: NEGOCIACAO_NAO_ENCONTRADA', async () => {
		m = await montar(TipoRenda.INFORMAL, false)
		expect(await erroDe(listar())).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(await erroDe(listar({}))).toMatchObject({ code: 'NAO_AUTENTICADO' })
	})
})
