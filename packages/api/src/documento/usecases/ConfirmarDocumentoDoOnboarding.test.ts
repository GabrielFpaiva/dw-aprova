import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { Usuario } from '@equipe/entities'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Jornada } from '@jornada/entities'
import { MockJornadaRepository } from '@jornada/repositories'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { PreAnalise } from '@pre-analise/entities'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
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
	let preAnalises: MockPreAnaliseRepository
	let usuarios: MockUsuarioRepository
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
		preAnalises = new MockPreAnaliseRepository()
		usuarios = new MockUsuarioRepository()
		const negociacoes = new MockNegociacaoRepository()
		handler = new ConfirmarDocumentoDoOnboarding(
			documentos,
			jornadas,
			storage,
			clientes,
			preAnalises,
			negociacoes,
			new MockProcessoCaixaRepository(negociacoes),
			usuarios,
			new MockProcessosDoCorrespondente(),
		)
	})

	/**
	 * Task 106.5 (E-4, C-E4; decisão do consultor de 22/10, opção C): o confirmar roda antes do envio para análise, e
	 * por isso só reavalia a pré-análise que já existe. Sem linha, nada nasce aqui (nasce no `POST /jornada/analise`),
	 * e a trilha não leva `preAnalise`. Com linha encerrada, o reenvio reabre com o mesmo correspondente.
	 */
	describe('pré-análise (task 106.5)', () => {
		const X = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
		const enviado = () =>
			storage.enviados.set(`documento/${id}`, { bytes: new Uint8Array(1000), contentType: 'application/pdf' })
		const dadosDaTrilha = async () => (await eventosDe('confirmar_documento_do_onboarding')).map(e => e.dados)

		beforeEach(async () => {
			await usuarios.save(
				Usuario.restore({
					id: X,
					nome: 'Correspondente',
					email: 'x@dw.com',
					papel: Papel.CORRESPONDENTE,
					codigoCorretor: null,
					ativo: true,
					disponivel: true,
				}),
			)
		})

		it('sem pré-análise, o primeiro documento confirmado não a cria, e a trilha não fala dela', async () => {
			enviado()
			await handler.execute({ id }, { clienteId: CLIENTE })

			expect(await preAnalises.findDoCliente(CLIENTE)).toBeNull()
			expect((await dadosDaTrilha())[0]).not.toHaveProperty('preAnalise')
		})

		it('com a pré-análise encerrada, o reenvio confirmado a reabre com o mesmo correspondente', async () => {
			const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: new Date('2026-10-01') })
			pa.encerrar(new Date('2026-10-02'))
			await preAnalises.save(pa)
			enviado()

			await handler.execute({ id }, { clienteId: CLIENTE })

			const reaberta = await preAnalises.findDoCliente(CLIENTE)
			expect([reaberta?.aberta, reaberta?.correspondenteId, reaberta?.reaberturas]).toEqual([true, X, 1])
			expect((await dadosDaTrilha())[0]?.preAnalise).toEqual({
				correspondenteAntes: null,
				correspondenteDepois: X,
			})
		})

		it('a repetição da confirmação com a pré-análise aberta não troca nada', async () => {
			await preAnalises.save(PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: new Date() }))
			enviado()
			await handler.execute({ id }, { clienteId: CLIENTE })
			await handler.execute({ id }, { clienteId: CLIENTE })

			expect((await dadosDaTrilha()).map(d => [d.retomada, d.preAnalise])).toEqual([
				[false, { correspondenteAntes: X, correspondenteDepois: X }],
				[true, { correspondenteAntes: X, correspondenteDepois: X }],
			])
		})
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
