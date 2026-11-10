import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { EventoDoHistorico, FinalidadeDownload, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import {
	AcessoDocumentoRepository,
	DocumentoPersonalizadoRepository,
	DocumentoRepository,
	EventoDocumentoRepository,
	TrilhaDosDocumentos,
} from '@documento/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { DrizzleProcessoCaixaRepository } from '@financiamento/repositories'
import { DrizzleJornadaRepository } from '@jornada/repositories'
import { AvisoDaPreAprovacao } from '@jornada/usecases/AvisoDaPreAprovacao'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { DrizzlePreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import { MockEmailProvider } from '@shared/email'
import { MockCarimbador } from '@shared/pdf'
import { MockDocumentoStorage } from '@shared/storage'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarEvento,
	criarNegociacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { AbrirArquivoDoDocumento } from './AbrirArquivoDoDocumento'
import { AprovarDocumento } from './AprovarDocumento'
import { BaixarDocumento } from './BaixarDocumento'
import { ConfirmarAnexo } from './ConfirmarAnexo'
import { DevolverDocumento } from './DevolverDocumento'
import { HistoricoDosDocumentos } from './HistoricoDosDocumentos'
import { IniciarAnexo } from './IniciarAnexo'
import { IniciarAnexoPersonalizado } from './IniciarAnexoPersonalizado'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'corresp@dw.com', papel: Papel.CORRESPONDENTE },
}
/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

type Quem = typeof corretor | typeof gerente | typeof correspondente

/**
 * A linha do tempo dos documentos da B09 (task 14), contra o Postgres: os eventos saem da trilha que
 * os usecases de verdade gravam, com o nome de quem agiu lido de `usuario`, e no recorte de quem lê.
 */
describe('HistoricoDosDocumentos — a linha do tempo da B09', () => {
	let bed: TestBed
	let storage: MockDocumentoStorage
	let clienteId: string
	let negociacaoId: string

	const repos = () => ({
		documentos: bed.resolve<DocumentoRepository>(DocumentoRepository),
		negociacoes: bed.resolve<NegociacaoRepository>(NegociacaoRepository),
		clientes: bed.resolve<ClienteRepository>(ClienteRepository),
		acessos: bed.resolve<AcessoDocumentoRepository>(AcessoDocumentoRepository),
		eventos: bed.resolve<EventoDocumentoRepository>(EventoDocumentoRepository),
		trilha: bed.resolve<TrilhaDosDocumentos>(TrilhaDosDocumentos),
		usuarios: bed.resolve<UsuarioRepository>(UsuarioRepository),
		preAnalises: new DrizzlePreAnaliseRepository(),
	})

	/** O que a decisão do correspondente usa além do alcance (task 106.5); aqui os documentos são de negociação. */
	const daDecisao = (r: ReturnType<typeof repos>) =>
		[
			r.preAnalises,
			new DrizzleJornadaRepository(),
			new DrizzleProcessoCaixaRepository(),
			r.usuarios,
			bed.resolve<ProcessosDoCorrespondente>(ProcessosDoCorrespondente),
			new AvisoDaPreAprovacao(new MockEmailProvider()),
		] as const

	const historico = (quem: Quem = corretor, id = clienteId, r = repos()) =>
		new HistoricoDosDocumentos(
			r.clientes,
			r.documentos,
			r.negociacoes,
			r.acessos,
			r.trilha,
			r.preAnalises,
		).execute({ id }, quem)

	/** Troca o papel de alguém da equipe, como `EditarPermissoes` faria. */
	const trocarPapel = (id: string, papel: Papel) =>
		db.update(usuario).set({ papel }).where(eq(usuario.id, id))

	/** O anexo do corretor, pelos dois passos de verdade. */
	async function anexar(tipo: TipoDocumento): Promise<string> {
		const r = repos()
		const { documentoId } = await new IniciarAnexo(r.documentos, r.negociacoes, r.clientes, storage).execute(
			{ negociacaoId, tipo, nomeArquivo: 'rg.pdf', contentType: 'application/pdf', tamanhoBytes: 1_000 },
			corretor,
		)
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1_000),
			contentType: 'application/pdf',
		})
		await new ConfirmarAnexo(
			r.documentos,
			r.negociacoes,
			r.clientes,
			storage,
			r.acessos,
			r.preAnalises,
		).execute({ id: documentoId }, corretor)
		return documentoId
	}

	const devolver = (id: string, motivo: string) => {
		const r = repos()
		return new DevolverDocumento(r.documentos, r.negociacoes, r.clientes, r.acessos, ...daDecisao(r)).execute(
			{ id, motivo },
			correspondente,
		)
	}
	const aprovar = (id: string) => {
		const r = repos()
		return new AprovarDocumento(r.documentos, r.negociacoes, r.clientes, r.acessos, ...daDecisao(r)).execute(
			{ id },
			correspondente,
		)
	}
	const abrir = (id: string, quem: Quem) => {
		const r = repos()
		return new AbrirArquivoDoDocumento(
			r.documentos,
			r.negociacoes,
			r.clientes,
			r.eventos,
			storage,
			r.acessos,
			r.usuarios,
			new MockCarimbador(),
			r.preAnalises,
		).execute({ id }, quem)
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [DOCUMENTO_REGISTRY, CLIENTE_REGISTRY, NEGOCIACAO_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		storage = new MockDocumentoStorage()
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const unidade = await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })
		const ana = await criarCliente({ nome: 'Ana Paula Santos', cpf: '52998224725', corretorId: CORRETOR_ID })
		clienteId = ana.id
		negociacaoId = (
			await criarNegociacao({
				clienteId,
				unidadeId: unidade.id,
				corretorId: CORRETOR_ID,
				correspondenteId: CORRESPONDENTE_ID,
			})
		).id
	})
	afterAll(() => bed.destroy())

	it('anexado, correção com motivo, reanexado e aprovado, com o nome de quem fez e em ordem', async () => {
		const primeiro = await anexar(TipoDocumento.RG_CPF)
		await devolver(primeiro, 'Foto do RG ilegível')
		const segundo = await anexar(TipoDocumento.RG_CPF)
		await aprovar(segundo)

		const { eventos } = await historico()

		expect(eventos.map(e => [e.tipo, e.evento, e.autor?.nome ?? null])).toEqual([
			[TipoDocumento.RG_CPF, EventoDoHistorico.ANEXADO, 'Corretor de Teste'],
			[TipoDocumento.RG_CPF, EventoDoHistorico.CORRECAO_SOLICITADA, 'Correspondente de Teste'],
			[TipoDocumento.RG_CPF, EventoDoHistorico.ANEXADO, 'Corretor de Teste'],
			[TipoDocumento.RG_CPF, EventoDoHistorico.APROVADO, 'Correspondente de Teste'],
		])
		expect(eventos.map(e => e.documentoId)).toEqual([primeiro, primeiro, segundo, segundo])
		expect(eventos.map(e => e.tentativa)).toEqual([1, 1, 2, 2])
		expect(eventos[1]?.motivo).toBe('Foto do RG ilegível')
		expect(eventos[1]?.autor?.papel).toBe(Papel.CORRESPONDENTE)
		// o que o corretor fez vem marcado: a tela diz "você"
		expect(eventos.map(e => e.doLeitor)).toEqual([true, false, true, false])
	})

	it('nada de `dados` crus: só o motivo da correção e a finalidade do download', async () => {
		const id = await anexar(TipoDocumento.RG_CPF)
		const r = repos()
		await new BaixarDocumento(
			r.documentos,
			r.negociacoes,
			r.clientes,
			r.usuarios,
			r.eventos,
			storage,
			new MockCarimbador(),
			r.acessos,
			r.preAnalises,
		).execute(
			{ id, finalidade: FinalidadeDownload.OUTRO, descricao: 'mandar ao cartório do CPF 529...' },
			corretor,
		)

		const { eventos } = await historico()

		const baixado = eventos.find(e => e.evento === EventoDoHistorico.BAIXADO)
		expect(baixado?.finalidade).toBe(FinalidadeDownload.OUTRO)
		expect(JSON.stringify(eventos)).not.toContain('cartório')
		for (const e of eventos) expect(Object.keys(e)).not.toContain('dados')
	})

	it('abrir e baixar: o corretor vê os dele, não os do correspondente', async () => {
		const id = await anexar(TipoDocumento.RG_CPF)
		await abrir(id, correspondente)
		await abrir(id, corretor)

		const { eventos } = await historico()

		const acessos = eventos.filter(e => e.evento === EventoDoHistorico.ABERTO)
		expect(acessos).toHaveLength(1)
		expect(acessos[0]?.doLeitor).toBe(true)
	})

	it('o Gerente lê só leitura: os mesmos eventos, e os acessos do corretor', async () => {
		const id = await anexar(TipoDocumento.RG_CPF)
		await abrir(id, correspondente)
		await abrir(id, corretor)
		await abrir(id, gerente)

		const { eventos } = await historico(gerente)

		expect(eventos.map(e => e.evento)).toEqual([EventoDoHistorico.ANEXADO, EventoDoHistorico.ABERTO])
		expect(eventos.map(e => e.autor?.nome)).toEqual(['Corretor de Teste', 'Corretor de Teste'])
		expect(eventos.every(e => !e.doLeitor)).toBe(true)
	})

	it('outro corretor não lê: responde como se o cliente não existisse', async () => {
		await anexar(TipoDocumento.RG_CPF)

		expect((await erroDe(historico(outroCorretor)))?.code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('o correspondente não lê a B09', async () => {
		expect((await erroDe(historico(correspondente)))?.code).toBe('NAO_AUTORIZADO')
	})

	it('documento de negociação de outro corretor, ou com o acesso expirado, fica de fora', async () => {
		const emp = await criarEmpreendimento({ nome: 'Parque das Flores' })
		const unidade = await criarUnidade(emp.id, { bloco: 'T1', numero: '101' })
		const encerrada = new Date('2026-06-01T12:00:00Z')
		const deOutro = await criarNegociacao({
			clienteId,
			unidadeId: unidade.id,
			corretorId: OUTRO_CORRETOR,
			etapa: 'CANCELADA',
			encerradaEm: encerrada,
			motivoEncerramento: 'cliente desistiu',
		})
		const expirada = await criarNegociacao({
			clienteId,
			unidadeId: unidade.id,
			corretorId: CORRETOR_ID,
			etapa: 'CANCELADA',
			encerradaEm: encerrada,
			motivoEncerramento: 'cliente desistiu',
		})
		for (const neg of [deOutro, expirada]) {
			const doc = await criarDocumento({
				clienteId,
				negociacaoId: neg.id,
				tipo: 'COMPROVANTE_RESIDENCIA',
				situacao: 'APROVADO',
				origem: 'WHATSAPP',
				anexadoPor: neg.corretorId,
				revisadoPor: CORRESPONDENTE_ID,
				revisadoEm: encerrada,
			})
			await criarEvento({
				acao: 'aprovar_documento',
				autorTipo: 'USUARIO',
				autorId: CORRESPONDENTE_ID,
				entidade: 'documento',
				entidadeId: doc.id,
				clienteId,
				dados: { tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'APROVADO' },
			})
		}

		// fora do alcance não é "nenhum documento": a resposta diz quantos ficaram de fora (revisar-pr da #150)
		expect(await historico()).toEqual({ eventos: [], foraDoAlcance: 2 })
		// o Gerente vê tudo
		const doGerente = await historico(gerente)
		expect(doGerente.eventos).toHaveLength(2)
		expect(doGerente.foraDoAlcance).toBe(0)
	})

	it('o envio do app e o abandono pela rotina, sem nome de pessoa', async () => {
		const doApp = await criarDocumento({
			clienteId,
			tipo: 'COMPROVANTE_RENDA',
			situacao: 'AGUARDANDO_REVISAO',
		})
		await criarEvento({
			acao: 'confirmar_documento_do_onboarding',
			autorTipo: 'CLIENTE',
			autorId: clienteId,
			entidade: 'documento',
			entidadeId: doApp.id,
			clienteId,
			dados: { tipo: 'COMPROVANTE_RENDA', situacao: 'AGUARDANDO_REVISAO', retomada: false },
			em: new Date('2026-08-10T12:00:00Z'),
		})
		const preso = await criarDocumento({
			clienteId,
			negociacaoId,
			tipo: 'FGTS',
			situacao: 'ABANDONADO',
			origem: 'WHATSAPP',
			anexadoPor: CORRETOR_ID,
		})
		await criarEvento({
			acao: 'recolher_anexo_abandonado',
			autorTipo: 'SISTEMA',
			entidade: 'documento',
			entidadeId: preso.id,
			clienteId,
			dados: { enviadoEm: '2026-08-11T12:00:00.000Z', horas: 24 },
			em: new Date('2026-08-12T12:00:00Z'),
		})

		const { eventos } = await historico()

		expect(eventos.map(e => [e.tipo, e.evento, e.autorTipo, e.autor])).toEqual([
			[TipoDocumento.COMPROVANTE_RENDA, EventoDoHistorico.ENVIADO_NO_APP, 'CLIENTE', null],
			[TipoDocumento.FGTS, EventoDoHistorico.ABANDONADO, 'SISTEMA', null],
		])
	})

	it('o papel é o da época do acesso, não o de hoje (review da #150)', async () => {
		const id = await anexar(TipoDocumento.RG_CPF)
		await abrir(id, correspondente)
		await abrir(id, corretor)
		// depois dos acessos, os dois trocam de papel (`EditarPermissoes`)
		await trocarPapel(CORRESPONDENTE_ID, Papel.CORRETOR)
		await trocarPapel(CORRETOR_ID, Papel.CORRESPONDENTE)

		const { eventos } = await historico(gerente)

		const acessos = eventos.filter(e => e.evento === EventoDoHistorico.ABERTO)
		expect(acessos.map(e => [e.autor?.nome, e.autor?.papel])).toEqual([['Corretor de Teste', Papel.CORRETOR]])
	})

	it('evento antigo sem o papel gravado: o papel de hoje é o plano B', async () => {
		const id = await anexar(TipoDocumento.RG_CPF)
		await criarEvento({
			acao: 'abrir_arquivo_do_documento',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			autorPapel: null,
			entidade: 'documento',
			entidadeId: id,
			clienteId,
			dados: {},
		})

		const { eventos } = await historico(gerente)

		const aberto = eventos.find(e => e.evento === EventoDoHistorico.ABERTO)
		expect(aberto?.autor).toEqual({ nome: 'Corretor de Teste', papel: Papel.CORRETOR })
	})

	it('o alcance é lido uma vez por negociação, não uma por tentativa (review da #150)', async () => {
		const primeiro = await anexar(TipoDocumento.RG_CPF)
		await devolver(primeiro, 'Foto ilegível')
		const segundo = await anexar(TipoDocumento.RG_CPF)
		await devolver(segundo, 'Cortado')
		await anexar(TipoDocumento.RG_CPF)
		await anexar(TipoDocumento.FGTS)
		const r = repos()
		const chamadas = { negociacao: 0, concessao: 0 }
		const negociacoes = Object.assign(Object.create(r.negociacoes), {
			findById: (...a: Parameters<NegociacaoRepository['findById']>) => {
				chamadas.negociacao += 1
				return r.negociacoes.findById(...a)
			},
		}) as NegociacaoRepository
		const acessos = Object.assign(Object.create(r.acessos), {
			temConcessaoViva: (...a: Parameters<AcessoDocumentoRepository['temConcessaoViva']>) => {
				chamadas.concessao += 1
				return r.acessos.temConcessaoViva(...a)
			},
		}) as AcessoDocumentoRepository

		const { eventos } = await historico(corretor, clienteId, { ...r, negociacoes, acessos })

		expect(new Set(eventos.map(e => e.documentoId)).size).toBe(4)
		expect(chamadas).toEqual({ negociacao: 1, concessao: 1 })
	})

	it('dois contracheques, duas vagas: cada evento diz a vaga do documento (review da #150)', async () => {
		const primeiro = await anexar(TipoDocumento.CONTRACHEQUE)
		const segundo = await anexar(TipoDocumento.CONTRACHEQUE)
		await devolver(primeiro, 'Mês errado')
		const reenvio = await anexar(TipoDocumento.CONTRACHEQUE)
		await aprovar(segundo)

		const { eventos } = await historico()

		expect(eventos.map(e => [e.documentoId, e.evento, e.vaga])).toEqual([
			[primeiro, EventoDoHistorico.ANEXADO, primeiro],
			[segundo, EventoDoHistorico.ANEXADO, segundo],
			[primeiro, EventoDoHistorico.CORRECAO_SOLICITADA, primeiro],
			[reenvio, EventoDoHistorico.ANEXADO, primeiro],
			[segundo, EventoDoHistorico.APROVADO, segundo],
		])
	})

	/**
	 * Revisor da #299 (P16): o contracheque da entrada devolvido na pré-aprovação e o reenvio pelo app são a mesma vaga,
	 * como na fila de correções (`devolucoesEmAberto`). Antes, o reenvio abria outra linha do tempo.
	 */
	it('o reenvio pelo app do devolvido da entrada segue na vaga dele', async () => {
		const em = (minuto: number) => new Date(`2026-10-20T12:${String(minuto).padStart(2, '0')}:00Z`)
		const base = { clienteId, tipo: 'CONTRACHEQUE' as const, origem: 'APP' as const }
		const devolvido = await criarDocumento({
			...base,
			situacao: 'DEVOLVIDO',
			tentativa: 1,
			enviadoEm: em(1),
			revisadoEm: em(2),
			revisadoPor: CORRESPONDENTE_ID,
			motivoDevolucao: 'Cortado',
		})
		const reenvio = await criarDocumento({
			...base,
			situacao: 'AGUARDANDO_REVISAO',
			tentativa: 2,
			enviadoEm: em(3),
		})
		const evento = (acao: string, documentoId: string, minuto: number, situacao: string) =>
			criarEvento({
				acao,
				autorTipo: 'CLIENTE',
				autorId: clienteId,
				entidade: 'documento',
				entidadeId: documentoId,
				clienteId,
				dados: { tipo: 'CONTRACHEQUE', situacao, retomada: false },
				em: em(minuto),
			})
		await evento('confirmar_documento_do_onboarding', devolvido.id, 1, 'AGUARDANDO_REVISAO')
		await evento('confirmar_documento_do_onboarding', reenvio.id, 3, 'AGUARDANDO_REVISAO')

		const { eventos } = await historico()

		expect(eventos.map(e => [e.documentoId, e.vaga])).toEqual([
			[devolvido.id, devolvido.id],
			[reenvio.id, devolvido.id],
		])
	})

	it('o acesso "por você" é só o que o leitor fez como corretor (segundo review da #150)', async () => {
		const id = await anexar(TipoDocumento.RG_CPF)
		// o corretor de hoje já foi Gerente: o que ele abriu naquela época não é acesso de corretor
		await trocarPapel(CORRETOR_ID, Papel.GERENTE)
		await abrir(id, { usuario: { ...corretor.usuario, papel: Papel.GERENTE } })
		await trocarPapel(CORRETOR_ID, Papel.CORRETOR)
		await abrir(id, corretor)

		const { eventos } = await historico()

		const acessos = eventos.filter(e => e.evento === EventoDoHistorico.ABERTO)
		expect(acessos.map(e => [e.doLeitor, e.autor?.papel])).toEqual([[true, Papel.CORRETOR]])
	})

	it('o contracheque em paralelo com um envio que só depois foi abandonado abre a sua vaga', async () => {
		const em = (minuto: number) => new Date(`2026-08-20T12:${String(minuto).padStart(2, '0')}:00Z`)
		const base = { clienteId, negociacaoId, tipo: 'CONTRACHEQUE' as const, origem: 'WHATSAPP' as const }
		// abandonado no minuto 9 (`updated_at`, a hora do abandono), depois de o paralelo nascer
		const preso = await criarDocumento({
			...base,
			situacao: 'ABANDONADO',
			tentativa: 1,
			enviadoEm: em(1),
			updatedAt: em(9),
		})
		const paralelo = await criarDocumento({
			...base,
			situacao: 'AGUARDANDO_REVISAO',
			tentativa: 2,
			enviadoEm: em(2),
		})
		await criarEvento({
			acao: 'confirmar_anexo',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			autorPapel: Papel.CORRETOR,
			entidade: 'documento',
			entidadeId: paralelo.id,
			clienteId,
			dados: { tipo: 'CONTRACHEQUE', situacao: 'AGUARDANDO_REVISAO' },
			em: em(3),
		})
		await criarEvento({
			acao: 'recolher_anexo_abandonado',
			autorTipo: 'SISTEMA',
			entidade: 'documento',
			entidadeId: preso.id,
			clienteId,
			dados: { enviadoEm: em(1).toISOString(), horas: 24 },
			em: em(9),
		})

		const { eventos } = await historico()

		expect(eventos.map(e => [e.documentoId, e.evento, e.vaga])).toEqual([
			[paralelo.id, EventoDoHistorico.ANEXADO, paralelo.id],
			[preso.id, EventoDoHistorico.ABANDONADO, preso.id],
		])
	})

	/** Task 89 (Codex na #222): o documento personalizado, uma vaga por pedido e não uma por tipo. */
	describe('documento personalizado', () => {
		const iniciarPersonalizado = async (
			vaga: { personalizadoId: string } | { nome: string; descricao: string },
			nomeArquivo = 'declaracao.pdf',
		) => {
			const r = repos()
			return new IniciarAnexoPersonalizado(
				r.documentos,
				bed.resolve<DocumentoPersonalizadoRepository>(DocumentoPersonalizadoRepository),
				r.negociacoes,
				r.clientes,
				storage,
			).execute(
				{ negociacaoId, ...vaga, nomeArquivo, contentType: 'application/pdf', tamanhoBytes: 1_000 },
				corretor,
			)
		}
		const confirmarPersonalizado = async (documentoId: string) => {
			const r = repos()
			storage.enviados.set(`documento/${documentoId}`, {
				bytes: new Uint8Array(1_000),
				contentType: 'application/pdf',
			})
			await new ConfirmarAnexo(
				r.documentos,
				r.negociacoes,
				r.clientes,
				storage,
				r.acessos,
				r.preAnalises,
			).execute({ id: documentoId }, corretor)
		}

		it('dois pedidos devolvidos: o reenvio do mais novo segue na vaga dele, e não na do mais antigo', async () => {
			const antigo = await iniciarPersonalizado({ nome: 'Declaração do empregador', descricao: 'assinada' })
			await confirmarPersonalizado(antigo.documentoId)
			const novo = await iniciarPersonalizado({ nome: 'Extrato do aluguel', descricao: 'de setembro' })
			await confirmarPersonalizado(novo.documentoId)
			await devolver(antigo.documentoId, 'Sem a assinatura')
			await devolver(novo.documentoId, 'Ilegível')

			const reenvio = await iniciarPersonalizado({ personalizadoId: novo.personalizadoId }, 'extrato.pdf')
			await confirmarPersonalizado(reenvio.documentoId)

			const { eventos } = await historico()
			const doReenvio = eventos.find(e => e.documentoId === reenvio.documentoId)
			expect(doReenvio?.vaga).toBe(novo.documentoId)
		})

		it('o arquivo novo que toma a vaga de um envio preso deixa o abandono na linha do tempo', async () => {
			const preso = await iniciarPersonalizado({ nome: 'Declaração do empregador', descricao: 'assinada' })
			const novo = await iniciarPersonalizado({ personalizadoId: preso.personalizadoId }, 'outra.pdf')
			await confirmarPersonalizado(novo.documentoId)

			const { eventos } = await historico()
			expect(eventos.map(e => [e.documentoId, e.evento])).toEqual(
				expect.arrayContaining([
					[preso.documentoId, EventoDoHistorico.ABANDONADO],
					[novo.documentoId, EventoDoHistorico.ANEXADO],
				]),
			)
		})
	})

	describe('com o relógio da aplicação atrás do banco', () => {
		afterEach(() => setSystemTime())

		it('o abandono e o anexo novo na mesma transação do IniciarAnexo: o novo segue na vaga do abandonado (revisar-pr da #150)', async () => {
			// a aplicação uma hora atrás do banco: `evento_auditoria.em` (defaultNow) fica no futuro dela.
			// `setSystemTime` congela o relógio: cada passo anda um segundo, como o tempo andaria.
			let agora = Date.now() - 60 * 60 * 1000
			const passo = () => {
				agora += 1_000
				setSystemTime(new Date(agora))
			}
			const r = repos()
			const iniciar = async (nomeArquivo: string) => {
				passo()
				const { documentoId } = await new IniciarAnexo(
					r.documentos,
					r.negociacoes,
					r.clientes,
					storage,
				).execute(
					{
						negociacaoId,
						tipo: TipoDocumento.CONTRACHEQUE,
						nomeArquivo,
						contentType: 'application/pdf',
						tamanhoBytes: 1_000,
					},
					corretor,
				)
				return documentoId
			}
			const confirmar = async (id: string) => {
				passo()
				storage.enviados.set(`documento/${id}`, {
					bytes: new Uint8Array(1_000),
					contentType: 'application/pdf',
				})
				await new ConfirmarAnexo(
					r.documentos,
					r.negociacoes,
					r.clientes,
					storage,
					r.acessos,
					r.preAnalises,
				).execute({ id }, corretor)
			}
			const primeiro = await iniciar('julho.pdf')
			await confirmar(primeiro)
			const preso = await iniciar('agosto.pdf')
			// as vagas cheias com um envio preso: este abandona o preso e nasce na mesma transação
			const novo = await iniciar('agosto-de-novo.pdf')
			await confirmar(novo)

			const { eventos } = await historico()

			expect(new Set([primeiro, preso, novo]).size).toBe(3)
			const vagaDe = Object.fromEntries(eventos.map(e => [e.documentoId, e.vaga]))
			expect(vagaDe).toEqual({ [primeiro]: primeiro, [preso]: preso, [novo]: preso })
		})
	})
})
