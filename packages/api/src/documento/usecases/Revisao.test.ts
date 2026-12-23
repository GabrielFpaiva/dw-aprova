import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { MockAcessoDocumentoRepository, MockDocumentoRepository } from '@documento/repositories'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { MockJornadaRepository } from '@jornada/repositories'
import { AvisoDaPreAprovacao } from '@jornada/usecases/AvisoDaPreAprovacao'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { PreAnalise } from '@pre-analise/entities'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockEmailProvider } from '@shared/email'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { AprovarDocumento, ConfirmarAnexo, DevolverDocumento, IniciarAnexo } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const OUTRO_CORRESPONDENTE = '8f2d5a91-7c3b-4e6a-9d18-4b7c2e5f9a63'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const outroCorrespondente = {
	usuario: { id: OUTRO_CORRESPONDENTE, email: 'outro@dw.com', papel: Papel.CORRESPONDENTE },
}

const entrada = (tipo = TipoDocumento.COMPROVANTE_RESIDENCIA) => ({
	tipo,
	nomeArquivo: 'comprovante de residência (março).pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_400_000,
})

describe('revisão de documento', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let negociacaoId: string
	let documentoId: string
	let enviandoId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		storage = new MockDocumentoStorage()
		acessos = new MockAcessoDocumentoRepository()

		/** `restore`, e não `create`, porque o cliente precisa nascer com o id fixo `CLIENTE`. */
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

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: CORRESPONDENTE,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value

		/** Documento em `AGUARDANDO_REVISAO` — o que os casos de aprovar/devolver revisam. */
		const iniciado = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(TipoDocumento.COMPROVANTE_RESIDENCIA) },
			corretor,
		)
		documentoId = iniciado.documentoId
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})
		await new ConfirmarAnexo(
			documentos,
			negociacoes,
			clientes,
			storage,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id: documentoId }, corretor)

		/** Um segundo documento, de outro tipo, que fica preso em `ENVIANDO` — sem `ConfirmarAnexo`. */
		const outro = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(TipoDocumento.RG_CPF) },
			corretor,
		)
		enviandoId = outro.documentoId
	})

	const daDecisao = () =>
		[
			new MockPreAnaliseRepository(),
			new MockJornadaRepository(),
			new MockProcessoCaixaRepository(negociacoes),
			new MockUsuarioRepository(),
			new MockProcessosDoCorrespondente(),
			new AvisoDaPreAprovacao(new MockEmailProvider()),
		] as const

	const aprovar = (ctx = correspondente) =>
		new AprovarDocumento(documentos, negociacoes, clientes, acessos, ...daDecisao()).execute(
			{ id: documentoId },
			ctx,
		)

	const aprovarOId = (id: string, ctx = correspondente) =>
		new AprovarDocumento(documentos, negociacoes, clientes, acessos, ...daDecisao()).execute({ id }, ctx)

	const devolver = (motivo: string, ctx = correspondente) =>
		new DevolverDocumento(documentos, negociacoes, clientes, acessos, ...daDecisao()).execute(
			{ id: documentoId, motivo },
			ctx,
		)

	it('o correspondente aprova e fica registrado quem revisou', async () => {
		const { situacao } = await aprovar()
		expect(situacao).toBe(SituacaoDocumento.APROVADO)
		expect((await documentos.findById(documentoId))?.revisadoPor?.value).toBe(CORRESPONDENTE)
		expect((await eventosDe('aprovar_documento'))[0]).toMatchObject({
			entidadeId: documentoId,
			autorId: CORRESPONDENTE,
		})
	})

	it('devolver sem motivo é recusado — a B09 precisa dizer o que pedir ao cliente', async () => {
		const { error } = await tryCatchAsync(() => devolver('   '))
		expect((error as BaseError).code).toBe('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO')
	})

	it('devolver guarda o motivo, que é o que vira tarefa para o corretor', async () => {
		const { motivo } = await devolver('Documento ilegível na parte do endereço.')
		expect(motivo).toBe('Documento ilegível na parte do endereço.')
		expect((await eventosDe('devolver_documento'))[0]?.dados).toMatchObject({
			motivo: 'Documento ilegível na parte do endereço.',
		})
	})

	it('correspondente de outra negociação não revisa', async () => {
		const { error } = await tryCatchAsync(() => aprovar(outroCorrespondente))
		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('não se aprova o que ainda está ENVIANDO', async () => {
		// documento recém-criado, sem ConfirmarAnexo
		const { error } = await tryCatchAsync(() => aprovarOId(enviandoId))
		expect((error as BaseError).code).toBe('TRANSICAO_DE_DOCUMENTO_INVALIDA')
	})

	/**
	 * Revisão de documento é do correspondente (spec do Hub sem admin, "Documento"); a gerente revisa no lugar dele
	 * desde 21/12 (pedido da Jhulyenne, coberto em `conducao/usecases/ForcarEtapa.test.ts`). O Financeiro, não.
	 */
	it('o Financeiro não aprova nem devolve', async () => {
		const financeiro = {
			usuario: { id: '2d7c9e14-3b5a-4f8e-9a61-7c2b4d6e8f10', email: 'fin@dw.com', papel: Papel.FINANCEIRO },
		}
		expect(((await tryCatchAsync(() => aprovar(financeiro))).error as BaseError).code).toBe('NAO_AUTORIZADO')
		expect(((await tryCatchAsync(() => devolver('ilegível', financeiro))).error as BaseError).code).toBe(
			'NAO_AUTORIZADO',
		)
	})

	it('o corretor não revisa o próprio anexo', async () => {
		const { error } = await tryCatchAsync(() => aprovar(corretor))
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})

/**
 * Task 106.5 (E-8, C-E8, C-E9, C-E4): o correspondente da pré-análise decide os documentos do onboarding do cliente
 * sem negociação. Com a jornada em EM_ANALISE, a decisão dele decide a pré-aprovação como a conferência do corretor
 * (`avaliarPreAprovacao`) e manda o mesmo aviso ao cliente, depois do commit; fora dela, só o documento. Depois, a
 * pré-análise é reavaliada: a última decisão a encerra.
 */
describe('decisão do correspondente da pré-análise', () => {
	const EMAIL = 'cliente@exemplo.com'
	const LEVA = [
		TipoDocumento.RG_CPF,
		TipoDocumento.CONTRACHEQUE,
		TipoDocumento.CONTRACHEQUE,
		TipoDocumento.COMPROVANTE_RESIDENCIA,
	]

	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let jornadas: MockJornadaRepository
	let preAnalises: MockPreAnaliseRepository
	let email: MockEmailProvider
	let leva: Documento[]

	const decisao = () =>
		[
			documentos,
			negociacoes,
			clientes,
			new MockAcessoDocumentoRepository(),
			preAnalises,
			jornadas,
			new MockProcessoCaixaRepository(negociacoes),
			new MockUsuarioRepository(),
			new MockProcessosDoCorrespondente(),
			new AvisoDaPreAprovacao(email),
		] as const
	const aprovar = (d: Documento, ctx = correspondente) =>
		new AprovarDocumento(...decisao()).execute({ id: d.id.value }, ctx)
	const devolver = (d: Documento, ctx = correspondente) =>
		new DevolverDocumento(...decisao()).execute({ id: d.id.value, motivo: 'ilegível' }, ctx)

	/** A jornada do cliente, sempre a mesma linha: o teste que a põe em outro estado sobrescreve, não cria outra. */
	const JORNADA = '0b7e3c55-1d2a-4f8b-9c64-2e5a7d9f1b30'
	const jornadaEm = async (estado: EstadoJornada) =>
		jornadas.save(Jornada.restore({ id: JORNADA, clienteId: CLIENTE, estado, documentosEnviados: 2 }))
	const estado = async () => (await jornadas.findByClienteId(CLIENTE))?.estado
	const preAnalise = async () => preAnalises.findDoCliente(CLIENTE)
	/** O corretor conferiu estes; os outros esperam a conferência dele. */
	const conferidos = async (...quais: Documento[]) => {
		for (const d of quais) {
			const atual = (await documentos.findById(d.id.value)) as Documento
			atual.conferirPeloCorretor(new Date())
			await documentos.save(atual)
		}
	}

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		jornadas = new MockJornadaRepository()
		preAnalises = new MockPreAnaliseRepository()
		email = new MockEmailProvider()
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: EMAIL,
				telefone: null,
				corretorId: CORRETOR,
				renda: { tipo: TipoRenda.FORMAL, valorMensalCentavos: null },
			}),
		)
		await jornadaEm(EstadoJornada.EM_ANALISE)
		leva = []
		for (const [i, tipo] of LEVA.entries()) {
			const d = Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: null,
				tipo,
				origem: OrigemDocumento.APP,
				nomeArquivo: 'a.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 10,
				anexadoPor: null,
				tentativa: i + 1,
			})
			d.confirmarEnvio()
			await documentos.save(d)
			leva.push(d)
		}
		await preAnalises.save(
			PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: CORRESPONDENTE, agora: new Date() }),
		)
	})

	const [RG, CC1, CC2, CR] = [0, 1, 2, 3]
	const doc = (i: number) => leva[i] as Documento
	const outros = (i: number) => leva.filter((_, j) => j !== i)

	it('alcança pela pré-análise aberta; outro correspondente não', async () => {
		expect((await aprovar(doc(CR))).situacao).toBe(SituacaoDocumento.APROVADO)
		expect((await erroDe(aprovar(doc(RG), outroCorrespondente))).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	/** `[lógica]` C-E8: aprovar/devolver × os outros já conferidos ou não × o tipo do documento → desfecho. */
	const tabela: {
		caso: string
		decidir: 'aprovar' | 'devolver'
		alvo: number
		outrosConferidos: boolean
		estadoDepois: EstadoJornada
		assunto: string | null
	}[] = [
		{
			caso: 'aprova o último sem conferência',
			decidir: 'aprovar',
			alvo: CC1,
			outrosConferidos: true,
			estadoDepois: EstadoJornada.CONTA_LIBERADA,
			assunto: 'Sua pré-aprovação saiu',
		},
		{
			caso: 'aprova com outros esperando o corretor',
			decidir: 'aprovar',
			alvo: CC1,
			outrosConferidos: false,
			estadoDepois: EstadoJornada.EM_ANALISE,
			assunto: null,
		},
		{
			caso: 'devolve a identidade, o resto conferido',
			decidir: 'devolver',
			alvo: RG,
			outrosConferidos: true,
			estadoDepois: EstadoJornada.PODE_CONTINUAR,
			assunto: 'Um documento precisa ser reenviado',
		},
		{
			caso: 'devolve a renda, o resto conferido',
			decidir: 'devolver',
			alvo: CC2,
			outrosConferidos: true,
			estadoDepois: EstadoJornada.DOCUMENTOS_PENDENTES,
			assunto: 'Um documento precisa ser reenviado',
		},
		{
			caso: 'devolve o comprovante, o resto conferido',
			decidir: 'devolver',
			alvo: CR,
			outrosConferidos: true,
			estadoDepois: EstadoJornada.DOCUMENTOS_PENDENTES,
			assunto: 'Um documento precisa ser reenviado',
		},
		{
			caso: 'devolve com outros esperando o corretor',
			decidir: 'devolver',
			alvo: CC2,
			outrosConferidos: false,
			estadoDepois: EstadoJornada.EM_ANALISE,
			assunto: null,
		},
	]
	for (const linha of tabela) {
		it(`em EM_ANALISE, ${linha.caso}: ${linha.estadoDepois}`, async () => {
			if (linha.outrosConferidos) await conferidos(...outros(linha.alvo))
			await (linha.decidir === 'aprovar' ? aprovar(doc(linha.alvo)) : devolver(doc(linha.alvo)))

			expect(await estado()).toBe(linha.estadoDepois)
			expect(email.enviados.map(e => [e.para, e.assunto])).toEqual(
				linha.assunto ? [[EMAIL, linha.assunto]] : [],
			)
		})
	}

	it('fora de EM_ANALISE, decide só o documento: a jornada fica e o cliente não é avisado', async () => {
		await jornadaEm(EstadoJornada.CONTA_LIBERADA)
		await conferidos(...outros(RG))

		expect((await devolver(doc(RG))).situacao).toBe(SituacaoDocumento.DEVOLVIDO)
		expect(await estado()).toBe(EstadoJornada.CONTA_LIBERADA)
		expect(email.enviados).toEqual([])
	})

	it('o aviso que falha não desfaz a decisão (C-E9)', async () => {
		email.falham.add(EMAIL)
		await conferidos(...outros(CC1))

		expect((await aprovar(doc(CC1))).situacao).toBe(SituacaoDocumento.APROVADO)
		expect((await documentos.findById(doc(CC1).id.value))?.situacao).toBe(SituacaoDocumento.APROVADO)
		expect(await estado()).toBe(EstadoJornada.CONTA_LIBERADA)
	})

	it('a pré-análise segue aberta enquanto há documento aguardando, e a última decisão a encerra (C-E4)', async () => {
		await conferidos(...leva)
		for (const i of [RG, CC1, CC2]) await aprovar(doc(i))
		expect((await preAnalise())?.aberta).toBe(true)

		await devolver(doc(CR))
		expect((await preAnalise())?.aberta).toBe(false)
		expect((await erroDe(aprovar(doc(RG)))).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('a trilha do aprovar grava o desfecho que a decisão deu e a pré-análise que segue aberta (E-12)', async () => {
		await conferidos(...outros(CC1))
		await aprovar(doc(CC1))

		const dados = (await eventosDe('aprovar_documento'))[0]?.dados
		expect(dados).toMatchObject({
			desfecho: 'APROVADA',
			preAnalise: { correspondenteAntes: CORRESPONDENTE, correspondenteDepois: CORRESPONDENTE },
		})
	})

	it('a trilha do devolver que encerra a pré-análise grava a troca: o correspondente deixa de ter acesso (E-12)', async () => {
		await conferidos(...leva)
		for (const i of [RG, CC1, CC2]) await aprovar(doc(i))
		await truncar(['evento_auditoria'])
		await devolver(doc(CR))

		const dados = (await eventosDe('devolver_documento'))[0]?.dados
		expect(dados).toMatchObject({
			// a jornada já saiu de EM_ANALISE na aprovação anterior que fechou a leva: esta devolução não decide nada
			desfecho: null,
			preAnalise: { correspondenteAntes: CORRESPONDENTE, correspondenteDepois: null },
		})
	})

	it('a trilha da decisão que não decide a pré-aprovação grava desfecho nulo, com a troca', async () => {
		await aprovar(doc(RG))

		expect((await eventosDe('aprovar_documento'))[0]?.dados).toMatchObject({
			desfecho: null,
			preAnalise: { correspondenteAntes: CORRESPONDENTE, correspondenteDepois: CORRESPONDENTE },
		})
	})

	it('a segunda decisão no mesmo documento recebe a recusa de transição', async () => {
		await aprovar(doc(RG))
		expect((await erroDe(devolver(doc(RG)))).code).toBe('TRANSICAO_DE_DOCUMENTO_INVALIDA')
	})
})
