import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { Jornada } from '@jornada/entities'
import { MockJornadaRepository } from '@jornada/repositories'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { ConfirmarDocumentoDoOnboarding } from './ConfirmarDocumentoDoOnboarding'
import { EnviarDocumentoDoOnboarding } from './EnviarDocumentoDoOnboarding'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const OUTRO = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

describe('confirmação do onboarding', () => {
	let documentos: MockDocumentoRepository
	let jornadas: MockJornadaRepository
	let clientes: MockClienteRepository
	let storage: MockDocumentoStorage
	let handler: ConfirmarDocumentoDoOnboarding
	let id: string
	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		documentos = new MockDocumentoRepository()
		jornadas = new MockJornadaRepository()
		storage = new MockDocumentoStorage()
		const jornada = Jornada.create({ clienteId: CLIENTE })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.rendaInformada(TipoRenda.FORMAL)
		await jornadas.save(jornada)
		clientes = new MockClienteRepository()
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: null,
				renda: { tipo: TipoRenda.FORMAL, valorMensalCentavos: null },
			}),
		)
		const inicio = await new EnviarDocumentoDoOnboarding(documentos, jornadas, storage, clientes).execute(
			{ nomeArquivo: 'renda.pdf', contentType: 'application/pdf', tamanhoBytes: 1000 },
			{ clienteId: CLIENTE },
		)
		id = inicio.documentoId
		handler = new ConfirmarDocumentoDoOnboarding(documentos, jornadas, storage, clientes)
	})
	it('não conta URL assinada sem arquivo', async () => {
		expect(await erroDe(handler.execute({ id }, { clienteId: CLIENTE }))).toMatchObject({
			code: 'DOCUMENTO_NAO_ENVIADO',
		})
		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(0)
	})
	it('conta uma única vez, mesmo repetindo a confirmação', async () => {
		storage.enviados.set(`documento/${id}`, { bytes: new Uint8Array(1000), contentType: 'application/pdf' })
		await handler.execute({ id }, { clienteId: CLIENTE })
		const resposta = await handler.execute({ id }, { clienteId: CLIENTE })
		expect(resposta.documentosEnviados).toBe(1)
		expect(resposta.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
		expect(
			(await eventosDe('confirmar_documento_do_onboarding')).map(e => [e.autorTipo, e.dados.retomada]),
		).toEqual([
			['CLIENTE', false],
			['CLIENTE', true],
		])
	})
	it('usa somente o cliente autenticado e esconde documento de outro cliente', async () => {
		expect(await erroDe(handler.execute({ id }, {}))).toMatchObject({ code: 'NAO_AUTENTICADO' })
		expect(await erroDe(handler.execute({ id, clienteId: CLIENTE }, { clienteId: OUTRO }))).toMatchObject({
			code: 'DOCUMENTO_NAO_ENCONTRADO',
		})
	})
	it('recusa tamanho real diferente, excesso de tamanho e MIME não carimbável', async () => {
		for (const arquivo of [
			{ bytes: new Uint8Array(999), contentType: 'application/pdf' },
			{ bytes: new Uint8Array(10 * 1024 * 1024 + 1), contentType: 'application/pdf' },
			{ bytes: new Uint8Array(1000), contentType: 'image/heic' },
		]) {
			storage.enviados.set(`documento/${id}`, arquivo)
			expect(await erroDe(handler.execute({ id }, { clienteId: CLIENTE }))).toMatchObject({
				code: 'ARQUIVO_DO_DOCUMENTO_INVALIDO',
			})
		}
		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(0)
		expect((await documentos.findById(id))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})
	it('sem renda no cliente, a confirmação recusa com TIPO_RENDA_NAO_ESCOLHIDO e não conta', async () => {
		// a renda some depois do envio (o documento ficou ENVIANDO): sem ela, não há quanto contar
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: null,
				renda: null,
			}),
		)
		storage.enviados.set(`documento/${id}`, { bytes: new Uint8Array(1000), contentType: 'application/pdf' })
		expect(await erroDe(handler.execute({ id }, { clienteId: CLIENTE }))).toMatchObject({
			code: 'TIPO_RENDA_NAO_ESCOLHIDO',
		})
		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(0)
	})
})
