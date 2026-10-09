import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { MockDocumentoPersonalizadoRepository, MockDocumentoRepository } from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, CORRESPONDENTE_ID, eventosDe, truncar } from '@test/support'
import { CancelarPedidoDeDocumento, IniciarAnexoPersonalizado, PedirDocumentoPersonalizado } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const como = (id: string, papel: Papel) => ({ usuario: { id, email: `${id}@dw.com`, papel } })
const corretor = como(CORRETOR, Papel.CORRETOR)
const correspondente = como(CORRESPONDENTE_ID, Papel.CORRESPONDENTE)
const gerente = como(ADMIN_ID, Papel.GERENTE)

const PEDIDO = { nome: 'Declaração do empregador', descricao: 'Com o salário de setembro, assinada pelo RH' }
const ARQUIVO = { nomeArquivo: 'declaracao.pdf', contentType: 'application/pdf', tamanhoBytes: 120_000 }

/**
 * Task 97 (pedida pelo Gabriel em 09/10, depois da 89): quem pediu um documento personalizado cancela o
 * pedido feito por engano, enquanto ninguém anexou. O Gerente também. A vaga sai, e fica o evento.
 */
describe('cancelar pedido de documento personalizado', () => {
	let documentos: MockDocumentoRepository
	let vagas: MockDocumentoPersonalizadoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let negociacao: Negociacao

	beforeEach(async () => {
		await truncar(['evento_auditoria', 'regra_operacional'])
		documentos = new MockDocumentoRepository()
		vagas = new MockDocumentoPersonalizadoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: CORRETOR,
			}),
		)
		negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: CORRESPONDENTE_ID,
		})
		await negociacoes.save(negociacao)
	})

	const pedir = (ctx: ReturnType<typeof como>) =>
		new PedirDocumentoPersonalizado(vagas, negociacoes, clientes).execute(
			{ negociacaoId: negociacao.id.value, ...PEDIDO },
			ctx,
		)

	const cancelar = (id: string, ctx: ReturnType<typeof como>) =>
		new CancelarPedidoDeDocumento(vagas, documentos, negociacoes, clientes).execute({ id }, ctx)

	const codigo = async (promessa: () => Promise<unknown>) =>
		((await tryCatchAsync(promessa)).error as BaseError | undefined)?.code

	it('quem pediu cancela: a vaga sai e o evento fica, sem o nome nem a descrição', async () => {
		const { id } = await pedir(correspondente)

		await cancelar(id, correspondente)

		expect(await vagas.findById(id)).toBeNull()
		const [evento] = await eventosDe('cancelar_pedido_de_documento')
		expect(evento).toMatchObject({
			entidade: 'documento_personalizado',
			entidadeId: id,
			clienteId: CLIENTE,
			dados: { negociacaoId: negociacao.id.value },
		})
		expect(JSON.stringify(evento?.dados)).not.toContain(PEDIDO.nome)
	})

	it('o Gerente cancela o pedido de outra pessoa', async () => {
		const { id } = await pedir(correspondente)

		await cancelar(id, gerente)

		expect(await vagas.findById(id)).toBeNull()
	})

	it('o corretor da negociação não cancela o pedido do correspondente', async () => {
		const { id } = await pedir(correspondente)

		expect(await codigo(() => cancelar(id, corretor))).toBe('PEDIDO_DE_OUTRA_PESSOA')
		expect(await vagas.findById(id)).not.toBeNull()
	})

	it('pedido que já tem arquivo (mesmo um envio em andamento) não se cancela', async () => {
		const { id } = await pedir(correspondente)
		await new IniciarAnexoPersonalizado(
			documentos,
			vagas,
			negociacoes,
			clientes,
			new MockDocumentoStorage(),
		).execute({ negociacaoId: negociacao.id.value, personalizadoId: id, ...ARQUIVO }, corretor)

		expect(await codigo(() => cancelar(id, correspondente))).toBe('PEDIDO_COM_ANEXO')
		expect(await vagas.findById(id)).not.toBeNull()
	})

	it('quem não alcança a negociação recebe "não encontrado", e a vaga fica', async () => {
		const { id } = await pedir(correspondente)

		expect(await codigo(() => cancelar(id, como(OUTRO_CORRETOR, Papel.CORRETOR)))).toBe(
			'DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO',
		)
		expect(await vagas.findById(id)).not.toBeNull()
	})

	it('vaga que não existe, ou já cancelada', async () => {
		const { id } = await pedir(correspondente)
		await cancelar(id, correspondente)

		expect(await codigo(() => cancelar(id, correspondente))).toBe('DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO')
	})

	it('negociação encerrada: o pedido dela não aparece mais, e não se cancela', async () => {
		const { id } = await pedir(correspondente)
		negociacao.cancelar('cliente desistiu', 30)
		await negociacoes.save(negociacao)

		expect(await codigo(() => cancelar(id, correspondente))).toBe('DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO')
	})
})
