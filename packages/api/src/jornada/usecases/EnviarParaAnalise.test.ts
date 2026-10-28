import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { RendaDeclarada } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { EnviarParaAnalise } from './EnviarParaAnalise'

const CTX = { clienteId: CLIENTE_ID }

describe('mandar a primeira leva para a análise (task 29, frente 4)', () => {
	let bed: TestBed
	let enviar: EnviarParaAnalise
	let jornadas: JornadaRepository
	let n = 0

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				DOCUMENTO_REGISTRY,
				INSTANCE_REGISTRY,
				// o envio reavalia a pré-análise (task 106.5): os repositórios da escolha e dos fatos
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
		})
		enviar = bed.resolve(EnviarParaAnalise)
		jornadas = bed.resolve(JornadaRepository)
	})

	/** Nome e telefone no cadastro: sem eles, toda tela é a do contato (task 119, D-2). */
	const informarContato = async (contato: { nome: string; telefone: string }) => {
		const clientes = bed.resolve<ClienteRepository>(ClienteRepository)
		const cliente = await clientes.findById(CLIENTE_ID)
		if (!cliente) throw new Error('cliente do cenário não semeado')
		cliente.informarDados(contato)
		await clientes.save(cliente)
	}

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		await informarContato({ nome: 'Maria da Silva', telefone: '83998765432' })
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const semearJornadaEm = async (
		estado: EstadoJornada,
		documentosEnviados: number,
		renda = TipoRenda.FORMAL,
	) => {
		const clientes = bed.resolve<ClienteRepository>(ClienteRepository)
		const cliente = await clientes.findById(CLIENTE_ID)
		cliente?.declararRenda(RendaDeclarada.criar({ tipo: renda }))
		if (cliente) await clientes.save(cliente)
		await jornadas.save(
			Jornada.restore({ id: crypto.randomUUID(), clienteId: CLIENTE_ID, estado, documentosEnviados }),
		)
	}
	/** O documento do app recebido (aguardando revisão), como a confirmação o deixa. */
	const semearDoApp = async (tipo: TipoDocumento) => {
		n++
		const d = Documento.criar({
			clienteId: CLIENTE_ID,
			negociacaoId: null,
			tipo,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'luz.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 10,
			anexadoPor: null,
			tentativa: n,
		})
		d.confirmarEnvio()
		await bed.resolve<DocumentoRepository>(DocumentoRepository).save(d)
		expect(d.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	}
	const semearComprovante = () => semearDoApp(TipoDocumento.COMPROVANTE_RESIDENCIA)
	/**
	 * A jornada com `enviados` contracheques contados, e os documentos que os contaram: desde o extrato na leva
	 * (#297), a análise confere tipo a tipo pela primeira leva, e não só pelo contador.
	 */
	const semearComContracheques = async (estado: EstadoJornada, enviados: number) => {
		await semearJornadaEm(estado, enviados)
		for (let i = 0; i < enviados; i++) await semearDoApp(TipoDocumento.CONTRACHEQUE)
	}

	it('com contracheques e comprovante, vai para EM_ANALISE e o app vê o explorar', async () => {
		await semearComContracheques(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		await semearComprovante()
		expect(await enviar.execute({}, CTX)).toEqual({
			estado: EstadoJornada.EM_ANALISE,
			telaAtual: TelaId.EXPLORAR,
		})
	})

	it('sem o comprovante: DOCUMENTOS_INCOMPLETOS, e a jornada não muda', async () => {
		await semearComContracheques(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		const erro = (await enviar.execute({}, CTX).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('DOCUMENTOS_INCOMPLETOS')
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
	})

	it('com um contracheque só: DOCUMENTOS_INCOMPLETOS', async () => {
		await semearComContracheques(EstadoJornada.DOCUMENTOS_PENDENTES, 1)
		await semearComprovante()
		expect(((await enviar.execute({}, CTX).catch(e => e)) as BaseError<string>).code).toBe(
			'DOCUMENTOS_INCOMPLETOS',
		)
	})

	it('o contador cheio sem os documentos de cada tipo: DOCUMENTOS_INCOMPLETOS (a régua é a da primeira leva)', async () => {
		await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		await semearDoApp(TipoDocumento.CONTRACHEQUE)
		await semearComprovante()
		expect(((await enviar.execute({}, CTX).catch(e => e)) as BaseError<string>).code).toBe(
			'DOCUMENTOS_INCOMPLETOS',
		)
	})

	it('repetido (toque duplo, recarga no 05F): devolve EM_ANALISE sem erro e audita a repetição (Review Focus 5)', async () => {
		await semearComContracheques(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		await semearComprovante()
		await enviar.execute({}, CTX)
		expect((await enviar.execute({}, CTX)).estado).toBe(EstadoJornada.EM_ANALISE)
		const eventos = await eventosDe('enviar_para_analise')
		expect(eventos.map(e => (e.dados as { repetida: boolean }).repetida)).toEqual([false, true])
	})

	// task 119 (C-D1): as duas saídas, a do envio e a da repetição, seguem a regra do contato
	it('sem nome no cadastro: a tela do contato no envio e na repetição', async () => {
		await semearComContracheques(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		await semearComprovante()
		await informarContato({ nome: '', telefone: '83998765432' })
		const esperado = { estado: EstadoJornada.EM_ANALISE, telaAtual: TelaId.DADOS_DE_CONTATO }
		expect(await enviar.execute({}, CTX)).toEqual(esperado)
		expect(await enviar.execute({}, CTX)).toEqual(esperado)
	})

	it('os dois toques ao mesmo tempo: um passa, o outro vê EM_ANALISE', async () => {
		await semearComContracheques(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		await semearComprovante()
		const r = await Promise.all([enviar.execute({}, CTX), enviar.execute({}, CTX)])
		expect(r.map(x => x.estado)).toEqual([EstadoJornada.EM_ANALISE, EstadoJornada.EM_ANALISE])
		const eventos = await eventosDe('enviar_para_analise')
		expect(eventos.map(e => (e.dados as { repetida: boolean }).repetida).sort()).toEqual([false, true])
	})

	/** Era a P2 (ia direto à análise); com a task 105, o informal manda o extrato pela entrada. */
	it('a renda trocada para informal antes de qualquer contracheque pede o extrato', async () => {
		await semearJornadaEm(EstadoJornada.TIPO_RENDA_ESCOLHIDO, 0, TipoRenda.INFORMAL)
		await semearComprovante()
		const erro = (await enviar.execute({}, CTX).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('DOCUMENTOS_INCOMPLETOS')
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
	})

	it('o informal vai com o extrato e o comprovante', async () => {
		await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 1, TipoRenda.INFORMAL)
		await semearDoApp(TipoDocumento.EXTRATO_BANCARIO)
		await semearComprovante()
		expect((await enviar.execute({}, CTX)).estado).toBe(EstadoJornada.EM_ANALISE)
	})

	it('fora do passo dos documentos: TRANSICAO_INVALIDA', async () => {
		await semearJornadaEm(EstadoJornada.IDENTIDADE_CONFIRMADA, 1, TipoRenda.INFORMAL)
		await semearDoApp(TipoDocumento.EXTRATO_BANCARIO)
		await semearComprovante()
		expect(((await enviar.execute({}, CTX).catch(e => e)) as BaseError<string>).code).toBe(
			'TRANSICAO_INVALIDA',
		)
	})
})
