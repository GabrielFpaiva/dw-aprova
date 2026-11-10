import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { AcaoDocumento, OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import {
	MockAcessoDocumentoRepository,
	MockDocumentoPersonalizadoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from '@documento/repositories'
import { Usuario } from '@equipe/entities'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { MockJornadaRepository } from '@jornada/repositories'
import { AvisoDaPreAprovacao } from '@jornada/usecases/AvisoDaPreAprovacao'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { PreAnalise } from '@pre-analise/entities'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import { MockEmailProvider } from '@shared/email'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import {
	AprovarDocumento,
	ConfirmarAnexo,
	DevolverDocumento,
	IniciarAnexo,
	ListarDevolvidosDoCorretor,
	ListarDocumentosDoCliente,
	ListarParaRevisao,
	ObterDocumento,
} from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const OUTRO_CLIENTE = '7e2a4c81-3f5d-4b96-8c02-1a7e5f3d9b64'
const UNIDADE_2 = '2b6d8a13-5c9e-4f27-8a41-3d6b9c2e5f80'
const INTERESSE_2 = '8c3e5a92-4d7f-4b16-9e38-2c5a8f1d3e64'
const NEGOCIACAO_ANTIGA_ID = '6e2f8a71-4c9d-4b83-9a02-7d1e6f4c8b30'
const OUTRO_CORRESPONDENTE = '5f8a2b61-9d3c-4e7a-8b15-6c2d4e9f1a37'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const outroCorrespondente = {
	usuario: { id: OUTRO_CORRESPONDENTE, email: 'outro-correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

const entrada = (tipo: TipoDocumento) => ({
	tipo,
	nomeArquivo: 'comprovante.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_000,
})

describe('as leituras — B09, fila de revisão e fila de correções', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let eventos: MockEventoDocumentoRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let usuarios: MockUsuarioRepository
	let preAnalises: MockPreAnaliseRepository
	let jornadas: MockJornadaRepository
	let negociacaoId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		eventos = new MockEventoDocumentoRepository()
		storage = new MockDocumentoStorage()
		acessos = new MockAcessoDocumentoRepository()
		usuarios = new MockUsuarioRepository()
		preAnalises = new MockPreAnaliseRepository()
		jornadas = new MockJornadaRepository()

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
	})

	/** Anexa e confirma pelo caminho normal — o mesmo par que `Anexo.test.ts` usa. */
	const anexarEConfirmar = async (tipo: TipoDocumento, negId = negociacaoId, ctx = corretor) => {
		const { documentoId } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId: negId, ...entrada(tipo) },
			ctx,
		)
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1000),
			contentType: 'application/pdf',
		})
		await new ConfirmarAnexo(documentos, negociacoes, clientes, storage, acessos, preAnalises).execute(
			{ id: documentoId },
			ctx,
		)
		return documentoId
	}

	/** O que a decisão do correspondente usa além do alcance (task 106.5): a pré-aprovação e a reavaliação. */
	const daDecisao = () =>
		[
			preAnalises,
			jornadas,
			new MockProcessoCaixaRepository(negociacoes),
			usuarios,
			new MockProcessosDoCorrespondente(),
			new AvisoDaPreAprovacao(new MockEmailProvider()),
		] as const

	const aprovar = (id: string, ctx = correspondente) =>
		new AprovarDocumento(documentos, negociacoes, clientes, acessos, ...daDecisao()).execute({ id }, ctx)

	const devolver = (id: string, motivo: string, ctx = correspondente) =>
		new DevolverDocumento(documentos, negociacoes, clientes, acessos, ...daDecisao()).execute(
			{ id, motivo },
			ctx,
		)

	const listarDoCliente = (ctx = corretor, clienteId = CLIENTE) =>
		new ListarDocumentosDoCliente(
			documentos,
			negociacoes,
			clientes,
			acessos,
			usuarios,
			new MockDocumentoPersonalizadoRepository(),
			preAnalises,
		).execute({ id: clienteId }, ctx)

	/** Os itens das duas levas e os de fora da regra, numa lista só: quem procura um tipo não liga para a seção. */
	const todosOsItens = async (ctx = corretor) => {
		const { levas, outros } = await listarDoCliente(ctx)
		return [...levas.flatMap(l => l.itens), ...outros]
	}

	/** A renda declarada do cliente do cenário (spec 2026-09-28) e o estado civil (task 105). */
	const declararRenda = (tipo: TipoRenda | null, estadoCivil: EstadoCivil | null = null) =>
		clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: CORRETOR,
				renda: tipo ? { tipo, valorMensalCentavos: null } : null,
				estadoCivil,
			}),
		)

	const obter = (id: string, ctx = correspondente) =>
		new ObterDocumento(documentos, negociacoes, clientes, eventos, acessos, preAnalises).execute({ id }, ctx)

	const listarParaRevisao = (ctx = correspondente) =>
		new ListarParaRevisao(documentos, negociacoes, preAnalises).execute({}, ctx)

	const listarDevolvidos = (ctx = corretor) =>
		new ListarDevolvidosDoCorretor(documentos, negociacoes).execute({}, ctx)

	/**
	 * O documento que o cliente mandou pelo app antes de haver negociação: `negociacaoId` nulo, sem
	 * quem anexou. Direto no repositório, porque `EnviarDocumentoDoOnboarding` pede a jornada.
	 */
	const doOnboarding = async (tipo = TipoDocumento.RG_CPF, clienteId = CLIENTE) => {
		const documento = Documento.criar({
			clienteId,
			negociacaoId: null,
			tipo,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1_000,
			anexadoPor: null,
			tentativa: 1,
		})
		documento.confirmarEnvio()
		await documentos.save(documento)
		return documento.id.value
	}

	const encerrarANegociacao = async () => {
		const negociacao = await negociacoes.findById(negociacaoId)
		negociacao?.cancelar('cliente desistiu', 30)
		if (negociacao) await negociacoes.save(negociacao)
	}

	it('filtra o correspondente antes da paginação', async () => {
		const proprio = await anexarEConfirmar(TipoDocumento.RG_CPF)
		const outra = Negociacao.criar({
			clienteId: OUTRO_CLIENTE,
			unidadeId: UNIDADE_2,
			corretorId: CORRETOR,
			interesseId: INTERESSE_2,
			correspondenteId: OUTRO_CORRETOR,
		})
		await negociacoes.save(outra)
		const alheio = await anexarEConfirmar(TipoDocumento.CERTIDAO_NASCIMENTO, outra.id.value)
		const handler = new ListarParaRevisao(documentos, negociacoes, preAnalises)
		const fila = await handler.execute({ limite: 1, offset: 0 }, correspondente)
		expect(fila.documentos.map(d => d.id)).toEqual([proprio])
		const inteira = await handler.execute({}, correspondente)
		expect(inteira.documentos.map(d => d.id)).not.toContain(alheio)
	})

	/** Revisão de documento é do correspondente (spec do Hub sem admin, "Documento"). */
	it('o Gerente não revisa documento, nem vê a fila', async () => {
		const handler = new ListarParaRevisao(documentos, negociacoes, preAnalises)
		const { error } = await tryCatchAsync(() =>
			handler.execute({}, { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }),
		)
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	describe('ListarDocumentosDoCliente — B09', () => {
		/** Cliente só com documentos do onboarding: a B09 precisa saber onde anexar a correção. */
		it('traz a negociação ativa do cliente, e nula depois de encerrada', async () => {
			expect((await listarDoCliente(corretor)).negociacaoAtivaId).toBe(negociacaoId)

			await encerrarANegociacao()

			expect((await listarDoCliente(corretor)).negociacaoAtivaId).toBeNull()
		})

		/**
		 * Achado do percurso de 29/09: o aviso da B09 dizia "O correspondente foi avisado." antes de a
		 * negociação ter correspondente, quando o aviso (`documentoParaRevisar`) não vai a ninguém.
		 */
		it('diz se a negociação ativa já tem correspondente, que é quem o anexo avisa', async () => {
			expect((await listarDoCliente(corretor)).correspondenteNaNegociacao).toBe(true)

			await encerrarANegociacao()
			expect((await listarDoCliente(corretor)).correspondenteNaNegociacao).toBe(false)

			await negociacoes.save(
				Negociacao.criar({
					clienteId: CLIENTE,
					unidadeId: UNIDADE,
					corretorId: CORRETOR,
					interesseId: INTERESSE,
					correspondenteId: null,
				}),
			)
			expect((await listarDoCliente(corretor)).correspondenteNaNegociacao).toBe(false)
		})

		/**
		 * Task 48: com o correspondente inativo, o aviso do anexo vai aos Gerentes (`responsavelOuGerentes`),
		 * e a B09 dizia "O correspondente foi avisado". A leitura diz quem o anexo avisa, pelo mesmo critério.
		 */
		it('diz quem o anexo avisa: o correspondente ativo, os Gerentes com ele inativo, ninguém sem ele', async () => {
			const rodrigo = Usuario.create({
				id: CORRESPONDENTE,
				nome: 'Rodrigo Caldas',
				email: 'correspondente@dw.com',
				papel: Papel.CORRESPONDENTE,
			})
			await usuarios.insert(rodrigo)
			expect((await listarDoCliente(corretor)).avisoDoAnexo).toBe('CORRESPONDENTE')

			rodrigo.desativar()
			await usuarios.save(rodrigo)
			// sem Gerente ativo, o aviso não vai a ninguém
			expect((await listarDoCliente(corretor)).avisoDoAnexo).toBe('NINGUEM')

			await usuarios.insert(
				Usuario.create({ id: ADMIN_ID, nome: 'Ana Lima', email: 'gerente@dw.com', papel: Papel.GERENTE }),
			)
			expect((await listarDoCliente(corretor)).avisoDoAnexo).toBe('GERENTE')
			// o Gerente também anexa pela B09, e a notificação não avisa quem fez (`derivar`)
			expect((await listarDoCliente(gerente)).avisoDoAnexo).toBe('NINGUEM')

			await usuarios.insert(
				Usuario.create({
					id: '3e9b7c14-6a2d-4f81-9c53-8d0e2a4b6f17',
					nome: 'Bruno Dias',
					email: 'bruno@dw.com',
					papel: Papel.GERENTE,
				}),
			)
			expect((await listarDoCliente(gerente)).avisoDoAnexo).toBe('GERENTE')

			await encerrarANegociacao()
			expect((await listarDoCliente(corretor)).avisoDoAnexo).toBeNull()
		})

		/** O WhatsApp do cabeçalho da B09: o telefone completo, para quem passou no gate do cliente. */
		it('traz o telefone do cliente', async () => {
			expect((await listarDoCliente(corretor)).telefone).toBeNull()

			await clientes.save(
				Cliente.restore({
					id: CLIENTE,
					cpf: '52998224725',
					nome: null,
					email: null,
					telefone: '83999994821',
					corretorId: CORRETOR,
				}),
			)

			expect((await listarDoCliente(corretor)).telefone).toBe('83999994821')
		})

		/** Anexo B, item 4: a vaga do devolvido aparecia "Pendente · aguardando envio do cliente", sem motivo. */
		it('a vaga com devolução em aberto traz o devolvido e o motivo; o reenvio a fecha', async () => {
			const devolvido = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await devolver(devolvido, 'foto cortada')

			const rg = (await todosOsItens(corretor)).find(i => i.tipo === TipoDocumento.RG_CPF)
			expect(rg?.documento?.id).toBe(devolvido)
			expect(rg?.documento?.situacao).toBe(SituacaoDocumento.DEVOLVIDO)
			expect(rg?.documento?.motivoDevolucao).toBe('foto cortada')

			const reenvio = await anexarEConfirmar(TipoDocumento.RG_CPF)

			const depois = (await todosOsItens(corretor)).filter(i => i.tipo === TipoDocumento.RG_CPF)
			expect(depois.map(i => i.documento?.id)).toEqual([reenvio])
		})

		it('a B09 devolve o motivo do acesso por documento, não um booleano', async () => {
			await anexarEConfirmar(TipoDocumento.RG_CPF)

			const itens = await todosOsItens(corretor)
			const rg = itens.find(i => i.tipo === TipoDocumento.RG_CPF)

			expect(rg?.acesso).toEqual({ alcanca: true, porque: 'NEGOCIACAO_ABERTA' })
		})

		/** Hub sem admin: o Gerente lista os documentos de qualquer cliente (decisão 11). */
		it('o Gerente lista os documentos do cliente, com o motivo de acesso GERENTE', async () => {
			await anexarEConfirmar(TipoDocumento.RG_CPF)

			const itens = await todosOsItens(gerente)
			const rg = itens.find(i => i.tipo === TipoDocumento.RG_CPF)

			expect(rg?.acesso).toEqual({ alcanca: true, porque: 'GERENTE' })
		})

		/** Anexo B, item 6: a linha escrevia "aprovado por 9923c25f-…", o id de quem decidiu. */
		it('traz o nome de quem aprovou, e nulo quando ninguém revisou', async () => {
			await usuarios.insert(
				Usuario.create({
					id: CORRESPONDENTE,
					nome: 'Rodrigo Caldas',
					email: 'correspondente@dw.com',
					papel: Papel.CORRESPONDENTE,
				}),
			)
			const rg = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await anexarEConfirmar(TipoDocumento.COMPROVANTE_RESIDENCIA)
			await aprovar(rg)

			const itens = await todosOsItens(corretor)
			const aprovado = itens.find(i => i.tipo === TipoDocumento.RG_CPF)?.documento
			const emRevisao = itens.find(i => i.tipo === TipoDocumento.COMPROVANTE_RESIDENCIA)?.documento

			expect(aprovado?.revisadoPorNome).toBe('Rodrigo Caldas')
			expect(emRevisao?.revisadoPorNome).toBeNull()
		})

		/** Segunda review da #201: com o Gerente anexando, "anexado por você" deixou de ser sempre verdade. */
		it('traz o nome de quem anexou', async () => {
			await usuarios.insert(
				Usuario.create({
					id: CORRETOR,
					nome: 'Rafael Lima',
					email: 'corretor@dw.com',
					papel: Papel.CORRETOR,
				}),
			)
			await anexarEConfirmar(TipoDocumento.RG_CPF)

			const itens = await todosOsItens(gerente)

			expect(itens.find(i => i.tipo === TipoDocumento.RG_CPF)?.documento?.anexadoPorNome).toBe('Rafael Lima')
		})

		it('tipo exigido sem documento aparece com documento nulo e sem motivo de acesso', async () => {
			const itens = await todosOsItens(corretor)
			const comprovante = itens.find(i => i.tipo === TipoDocumento.COMPROVANTE_RESIDENCIA)

			expect(comprovante?.documento).toBeNull()
			expect(comprovante?.acesso).toBeNull()
		})

		/** Task 105: o FGTS de quem tem carteira assinada é da segunda leva; sem estado civil, ela não pede certidão. */
		it('formal sem estado civil: primeira leva com 4 vagas, a segunda só com o FGTS, e o contador bate', async () => {
			await declararRenda(TipoRenda.FORMAL)
			const rg = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await aprovar(rg)
			await anexarEConfirmar(TipoDocumento.CONTRACHEQUE)
			await anexarEConfirmar(TipoDocumento.CARTEIRA_TRABALHO)
			await anexarEConfirmar(TipoDocumento.FGTS)

			const { levas, outros, renda, estadoCivil } = await listarDoCliente(corretor)
			const [primeira, segunda] = levas

			expect(renda).toEqual({ tipo: TipoRenda.FORMAL, valorMensalCentavos: null })
			expect(estadoCivil).toBeNull()
			expect(levas.map(l => l.leva)).toEqual(['PRIMEIRA', 'SEGUNDA'])
			expect(primeira?.exigidos).toBe(4)
			expect(primeira?.itens).toHaveLength(4)
			expect(primeira?.aprovados).toBe(1)
			expect(primeira?.aprovados).toBe(
				primeira?.itens.filter(i => i.documento?.situacao === 'APROVADO').length,
			)
			expect(
				primeira?.itens.filter(i => i.tipo === TipoDocumento.CONTRACHEQUE).map(i => i.documento !== null),
			).toEqual([true, false])
			expect(segunda?.exigidos).toBe(1)
			expect(segunda?.itens.map(i => [i.tipo, i.documento !== null])).toEqual([[TipoDocumento.FGTS, true]])
			expect(segunda?.aprovados).toBe(0)
			expect(outros.map(i => i.tipo)).toEqual([TipoDocumento.CARTEIRA_TRABALHO])
		})

		it('casado com carteira assinada: a segunda leva pede a certidão de estado civil e o FGTS', async () => {
			await declararRenda(TipoRenda.FORMAL, EstadoCivil.CASADO)
			await anexarEConfirmar(TipoDocumento.CERTIDAO_NASCIMENTO)

			const { levas, outros, estadoCivil } = await listarDoCliente(corretor)

			expect(estadoCivil).toBe(EstadoCivil.CASADO)
			expect(levas[1]?.itens.map(i => [i.tipo, i.documento !== null])).toEqual([
				[TipoDocumento.CERTIDAO_ESTADO_CIVIL, false],
				[TipoDocumento.FGTS, false],
			])
			// a certidão de nascimento não é a da vaga dele: fica de fora, sem sumir
			expect(outros.map(i => i.tipo)).toEqual([TipoDocumento.CERTIDAO_NASCIMENTO])
		})

		/**
		 * Review final da branch: a vaga só aceita o que a sinalização conta (esta negociação ou o
		 * onboarding). O contracheque de uma negociação anterior não fica verde na leva de agora — vai
		 * para outros, sem sumir.
		 */
		it('contracheque de negociação anterior não ocupa a vaga da atual: vai para outros', async () => {
			await declararRenda(TipoRenda.FORMAL)
			const antiga = Negociacao.restore({
				id: NEGOCIACAO_ANTIGA_ID,
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				etapa: EtapaNegociacao.CANCELADA,
				encerradaEm: new Date(),
				acessoCorretorAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
				motivoEncerramento: 'cliente desistiu',
			})
			await negociacoes.save(antiga)
			for (let i = 0; i < 2; i++) {
				const d = Documento.criar({
					clienteId: CLIENTE,
					negociacaoId: antiga.id.value,
					tipo: TipoDocumento.CONTRACHEQUE,
					origem: OrigemDocumento.WHATSAPP,
					nomeArquivo: `contracheque-${i}.pdf`,
					contentType: 'application/pdf',
					tamanhoBytes: 1_000,
					anexadoPor: CORRETOR,
					tentativa: i + 1,
				})
				d.confirmarEnvio()
				d.aprovar(CORRESPONDENTE)
				await documentos.save(d)
			}

			const { levas, outros } = await listarDoCliente(gerente)

			expect(
				levas[0]?.itens.filter(i => i.tipo === TipoDocumento.CONTRACHEQUE).map(i => i.documento),
			).toEqual([null, null])
			expect(levas[0]?.aprovados).toBe(0)
			expect(outros.map(i => i.tipo)).toEqual([TipoDocumento.CONTRACHEQUE, TipoDocumento.CONTRACHEQUE])
			// O corretor não os vê: a vaga vazia já pede o anexo para esta negociação (anexo B, item 28).
			expect((await listarDoCliente(corretor)).outros).toEqual([])
		})

		it('um terceiro contracheque do cliente não some: vai para outros', async () => {
			await declararRenda(TipoRenda.FORMAL)
			for (let i = 0; i < 3; i++) {
				const d = Documento.criar({
					clienteId: CLIENTE,
					negociacaoId: null,
					tipo: TipoDocumento.CONTRACHEQUE,
					origem: OrigemDocumento.APP,
					nomeArquivo: `contracheque-${i}.pdf`,
					contentType: 'application/pdf',
					tamanhoBytes: 1_000,
					anexadoPor: null,
					tentativa: i + 1,
				})
				d.confirmarEnvio()
				await documentos.save(d)
			}

			const { levas, outros } = await listarDoCliente(corretor)

			expect(levas[0]?.itens.filter(i => i.tipo === TipoDocumento.CONTRACHEQUE && i.documento)).toHaveLength(
				2,
			)
			expect(outros.map(i => i.tipo)).toEqual([TipoDocumento.CONTRACHEQUE])
		})

		it('sem renda declarada: primeira leva só com identidade e residência, e renda nula', async () => {
			const { levas, renda } = await listarDoCliente(corretor)

			expect(renda).toBeNull()
			expect(levas[0]?.itens.map(i => i.tipo)).toEqual([
				TipoDocumento.RG_CPF,
				TipoDocumento.COMPROVANTE_RESIDENCIA,
			])
		})

		it('a renda trocou de formal para informal: os contracheques anexados vão para outros, sem sumir', async () => {
			await declararRenda(TipoRenda.FORMAL)
			await anexarEConfirmar(TipoDocumento.CONTRACHEQUE)
			await anexarEConfirmar(TipoDocumento.CONTRACHEQUE)
			await declararRenda(TipoRenda.INFORMAL)

			const { levas, outros } = await listarDoCliente(corretor)

			// identidade, residência e o extrato, que o informal manda na primeira leva (task 105)
			expect(levas[0]?.exigidos).toBe(3)
			expect(levas[0]?.itens.map(i => i.tipo)).toContain(TipoDocumento.EXTRATO_BANCARIO)
			expect(outros.map(i => i.tipo)).toEqual([TipoDocumento.CONTRACHEQUE, TipoDocumento.CONTRACHEQUE])
		})

		/** A B09 escreve "até N MB" com o limite da G05 que vale agora; sem linha, os 10 do pen. */
		it('devolve o tamanho máximo por arquivo que vale agora', async () => {
			await truncar(['regra_operacional'])
			expect((await listarDoCliente(corretor)).limiteDeArquivoMb).toBe(10)

			await db.insert(regraOperacional).values({ tamanhoMaximoMb: 15 })
			expect((await listarDoCliente(corretor)).limiteDeArquivoMb).toBe(15)
			await truncar(['regra_operacional'])
		})

		/**
		 * Nota 2 do brief: a tela precisa da diferença entre "acesso expirou, dá pra pedir ao
		 * Gerente" e "você não tem nada a ver com este cliente". Um documento de negociação
		 * antiga do mesmo corretor cai no primeiro caso; um documento de negociação de outro
		 * corretor cai no segundo — e os dois continuam na lista, sem colapsar num booleano.
		 */
		it('distingue prazo expirado de fora de escopo, sem colapsar num booleano', async () => {
			const noventaDiasAtras = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)
			const negociacaoAntiga = Negociacao.restore({
				id: NEGOCIACAO_ANTIGA_ID,
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
				encerradaEm: noventaDiasAtras,
				// o que a negociação teria gravado ao encerrar: o prazo padrão, 30 dias
				acessoCorretorAte: new Date(noventaDiasAtras.getTime() + 30 * 24 * 60 * 60 * 1000),
				motivoEncerramento: null,
			})
			await negociacoes.save(negociacaoAntiga)

			// Tipo sem vaga: com negociação aberta, o corretor só vê o de negociação anterior assim (task 54).
			const documentoExpirado = Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: negociacaoAntiga.id.value,
				tipo: TipoDocumento.CARTEIRA_TRABALHO,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'carteira.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1_000,
				anexadoPor: CORRETOR,
				tentativa: 1,
			})
			documentoExpirado.confirmarEnvio()
			await documentos.save(documentoExpirado)

			const negociacaoDeOutro = Negociacao.criar({
				clienteId: CLIENTE,
				unidadeId: UNIDADE_2,
				corretorId: OUTRO_CORRETOR,
				interesseId: INTERESSE_2,
				correspondenteId: CORRESPONDENTE,
			})
			await negociacoes.save(negociacaoDeOutro)

			const documentoAlheio = Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: negociacaoDeOutro.id.value,
				tipo: TipoDocumento.IMPOSTO_RENDA,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'imposto.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1_000,
				anexadoPor: OUTRO_CORRETOR,
				tentativa: 1,
			})
			documentoAlheio.confirmarEnvio()
			await documentos.save(documentoAlheio)

			const itens = await todosOsItens(corretor)

			expect(itens.find(i => i.tipo === TipoDocumento.CARTEIRA_TRABALHO && i.documento)?.acesso).toEqual({
				alcanca: false,
				porque: 'PRAZO_EXPIRADO',
			})
			expect(itens.find(i => i.tipo === TipoDocumento.IMPOSTO_RENDA)?.acesso).toEqual({
				alcanca: false,
				porque: 'FORA_DE_ESCOPO',
			})

			/**
			 * A B09 escreve "acesso expirou em 01/09" com a data gravada no encerramento, não com um
			 * "30 dias" fixo; a negociação aberta não tem data.
			 */
			expect(
				itens.find(i => i.tipo === TipoDocumento.CARTEIRA_TRABALHO && i.documento)?.acessoTerminaEm,
			).toEqual(negociacaoAntiga.acessoCorretorAte)
			expect(itens.find(i => i.tipo === TipoDocumento.IMPOSTO_RENDA)?.acessoTerminaEm).toBeNull()
		})

		it('corretor de outra carteira não vê a lista do cliente', async () => {
			const { error } = await tryCatchAsync(() => listarDoCliente(outroCorretor))
			expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
		})
	})

	describe('ObterDocumento', () => {
		/** "Toda abertura e todo download vão para a auditoria" — a abertura é esta. */
		it('obter o documento grava um evento de ABERTURA', async () => {
			const documentoId = await anexarEConfirmar(TipoDocumento.COMPROVANTE_RESIDENCIA)

			await obter(documentoId, correspondente)

			const [evento] = await eventos.listarPorDocumento(documentoId)
			expect(evento?.acao).toBe(AcaoDocumento.ABERTURA)
			expect(evento?.finalidade).toBeNull()
			expect((await eventosDe('obter_documento'))[0]).toMatchObject({
				entidadeId: documentoId,
				clienteId: CLIENTE,
			})
		})

		it('acesso expirado responde ACESSO_AO_DOCUMENTO_EXPIRADO, não um 403 seco', async () => {
			const documentoId = await anexarEConfirmar(TipoDocumento.RG_CPF)
			const encerrada = Negociacao.restore({
				id: negociacaoId,
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: CORRESPONDENTE,
				etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
				encerradaEm: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
				// o que a negociação teria gravado ao encerrar: o prazo padrão, 30 dias
				acessoCorretorAte: new Date(
					new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).getTime() + 30 * 24 * 60 * 60 * 1000,
				),
				motivoEncerramento: null,
			})
			await negociacoes.save(encerrada)

			const { error } = await tryCatchAsync(() => obter(documentoId, corretor))
			expect((error as BaseError).code).toBe('ACESSO_AO_DOCUMENTO_EXPIRADO')

			expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
		})

		/**
		 * O round trip inteiro do "Pedir ao Gerente": prazo expirado, concessão gravada, e o
		 * corretor volta a alcançar o documento de verdade — não só o `temConcessaoViva` do
		 * repositório isolado. É a prova de que `contextoDoDocumento` lê a mesma concessão que
		 * `AprovarSolicitacao` grava, e não apenas que os dois compilam separados.
		 */
		it('concessão viva depois do prazo expirado: o corretor volta a alcançar', async () => {
			const documentoId = await anexarEConfirmar(TipoDocumento.RG_CPF)
			const encerrada = Negociacao.restore({
				id: negociacaoId,
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: CORRESPONDENTE,
				etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
				encerradaEm: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
				// o que a negociação teria gravado ao encerrar: o prazo padrão, 30 dias
				acessoCorretorAte: new Date(
					new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).getTime() + 30 * 24 * 60 * 60 * 1000,
				),
				motivoEncerramento: null,
			})
			await negociacoes.save(encerrada)

			const semConcessao = await tryCatchAsync(() => obter(documentoId, corretor))
			expect((semConcessao.error as BaseError).code).toBe('ACESSO_AO_DOCUMENTO_EXPIRADO')

			/** O que `AprovarSolicitacao` grava na mesma transação da decisão. */
			await acessos.conceder({
				negociacaoId,
				concedidoA: CORRETOR,
				concedidoPor: CORRESPONDENTE,
				motivo: 'processo em conferência com a Caixa',
				expiraEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
			})

			const resumo = await obter(documentoId, corretor)
			expect(resumo.id).toBe(documentoId)
		})

		it('documento fora do alcance responde DOCUMENTO_NAO_ENCONTRADO', async () => {
			const documentoId = await anexarEConfirmar(TipoDocumento.RG_CPF)

			const { error } = await tryCatchAsync(() => obter(documentoId, outroCorretor))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})
	})

	describe('ListarParaRevisao', () => {
		it('a fila de revisão só traz o que aguarda revisão', async () => {
			const aguardando = await anexarEConfirmar(TipoDocumento.RG_CPF)
			const aprovado = await anexarEConfirmar(TipoDocumento.CERTIDAO_NASCIMENTO)
			await aprovar(aprovado)
			const devolvido = await anexarEConfirmar(TipoDocumento.COMPROVANTE_RESIDENCIA)
			await devolver(devolvido, 'ilegível')

			const { documentos: fila } = await listarParaRevisao(correspondente)

			expect(fila).toHaveLength(1)
			expect(fila[0]?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
			expect(fila[0]?.id).toBe(aguardando)
		})

		/** Task 106.5 (C-E7): o cliente sem negociação, com a pré-análise aberta dele, entra na fila dele. */
		it('inclui os documentos do onboarding das pré-análises abertas dele, e só enquanto abertas', async () => {
			const daPreAnalise = await doOnboarding(TipoDocumento.RG_CPF, OUTRO_CLIENTE)
			const preAnalise = PreAnalise.abrir({
				clienteId: OUTRO_CLIENTE,
				correspondenteId: CORRESPONDENTE,
				agora: new Date('2026-10-20T12:00:00Z'),
			})
			await preAnalises.save(preAnalise)

			const ids = async (ctx: typeof correspondente) =>
				(await listarParaRevisao(ctx)).documentos.map(d => d.id)
			expect(await ids(correspondente)).toContain(daPreAnalise)
			expect(await ids(outroCorrespondente)).not.toContain(daPreAnalise)

			preAnalise.encerrar(new Date('2026-10-21T12:00:00Z'))
			await preAnalises.save(preAnalise)
			expect(await ids(correspondente)).not.toContain(daPreAnalise)
		})

		it('a pré-análise e a negociação ativa do mesmo cliente não duplicam o documento na fila', async () => {
			const id = await doOnboarding(TipoDocumento.RG_CPF)
			await preAnalises.save(
				PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: CORRESPONDENTE, agora: new Date() }),
			)

			expect((await listarParaRevisao(correspondente)).documentos.filter(d => d.id === id)).toHaveLength(1)
		})
	})

	describe('ListarDevolvidosDoCorretor', () => {
		it('a fila de correções do corretor só traz os devolvidos das negociações dele', async () => {
			const doCorretor = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await devolver(doCorretor, 'ilegível')

			await clientes.save(
				Cliente.restore({
					id: OUTRO_CLIENTE,
					cpf: '12345678909',
					nome: null,
					email: null,
					telefone: null,
					corretorId: OUTRO_CORRETOR,
				}),
			)
			const negociacaoDeOutro = Negociacao.criar({
				clienteId: OUTRO_CLIENTE,
				unidadeId: UNIDADE_2,
				corretorId: OUTRO_CORRETOR,
				interesseId: INTERESSE_2,
				correspondenteId: CORRESPONDENTE,
			})
			await negociacoes.save(negociacaoDeOutro)
			const doOutro = await anexarEConfirmar(TipoDocumento.RG_CPF, negociacaoDeOutro.id.value, outroCorretor)
			await devolver(doOutro, 'ilegível', correspondente)

			const { documentos: fila } = await listarDevolvidos(corretor)

			expect(fila).toHaveLength(1)
			expect(fila[0]?.negociacaoId).toBe(negociacaoId)
			expect(fila[0]?.id).toBe(doCorretor)
		})

		it('a correção reanexada sai da fila', async () => {
			const devolvido = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await devolver(devolvido, 'ilegível')
			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([devolvido])

			await anexarEConfirmar(TipoDocumento.RG_CPF)
			expect((await listarDevolvidos(corretor)).documentos).toEqual([])
		})

		it('corretor sem devolvidos recebe fila vazia, não erro', async () => {
			const { documentos: fila } = await listarDevolvidos(corretor)
			expect(fila).toEqual([])
		})
	})

	describe('documento do onboarding — fase 1B', () => {
		it('o correspondente da negociação ativa do cliente lê, aprova e devolve', async () => {
			const lido = await doOnboarding(TipoDocumento.RG_CPF)
			const aprovado = await doOnboarding(TipoDocumento.COMPROVANTE_RENDA)
			const devolvido = await doOnboarding(TipoDocumento.COMPROVANTE_RESIDENCIA)

			expect((await obter(lido)).id).toBe(lido)
			expect((await aprovar(aprovado)).situacao).toBe(SituacaoDocumento.APROVADO)
			expect((await devolver(devolvido, 'ilegível')).situacao).toBe(SituacaoDocumento.DEVOLVIDO)
		})

		it('outro correspondente não alcança — responde como se não existisse', async () => {
			const id = await doOnboarding()

			const { error } = await tryCatchAsync(() => aprovar(id, outroCorrespondente))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})

		it('com a negociação encerrada, o correspondente deixa de alcançar', async () => {
			const id = await doOnboarding()
			await encerrarANegociacao()

			const { error } = await tryCatchAsync(() => aprovar(id))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})

		it('entra na fila de revisão do correspondente da negociação ativa, e só na dele', async () => {
			const id = await doOnboarding()

			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).toContain(id)
			expect((await listarParaRevisao(outroCorrespondente)).documentos.map(d => d.id)).not.toContain(id)

			await encerrarANegociacao()
			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).not.toContain(id)
		})

		/** O anexo que já estava na negociação quando o correspondente devolveu não corrige a devolução. */
		it('devolvido depois de um anexo na negociação, continua na fila do corretor', async () => {
			const id = await doOnboarding(TipoDocumento.RG_CPF)
			await anexarEConfirmar(TipoDocumento.RG_CPF)
			await Bun.sleep(5)

			await devolver(id, 'foto cortada')

			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([id])
		})

		/**
		 * A devolução da pré-aprovação (task 29, frente 4, P16): o documento do app sem negociação volta, e o cliente
		 * reenvia pelo app. Sem o reenvio, a fila de correções mostra "Corrigir"; com ele, a devolução fecha.
		 */
		it('a devolução de um documento do app sem negociação fecha com o reenvio pelo app', async () => {
			const id = await doOnboarding(TipoDocumento.CONTRACHEQUE)
			const devolvido = (await documentos.findById(id)) as Documento
			devolvido.devolver(CORRETOR, 'Cortado')
			await documentos.save(devolvido)
			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([id])

			await Bun.sleep(5)
			await doOnboarding(TipoDocumento.CONTRACHEQUE)
			expect((await listarDevolvidos(corretor)).documentos).toEqual([])
		})

		it('devolvido, vira tarefa do corretor e volta pela negociação', async () => {
			const id = await doOnboarding(TipoDocumento.RG_CPF)
			await devolver(id, 'foto cortada')
			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([id])
			expect((await listarDevolvidos(outroCorretor)).documentos).toEqual([])

			const reenvio = await anexarEConfirmar(TipoDocumento.RG_CPF)
			expect((await listarDevolvidos(corretor)).documentos).toEqual([])
			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).toContain(reenvio)
		})
	})
})
