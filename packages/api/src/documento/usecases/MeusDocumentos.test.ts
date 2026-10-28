import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { SituacaoDoDocumentoNoApp } from '@documento/objects'
import { MockDocumentoRepository } from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { ConfirmarEnvioDaLeva } from './ConfirmarEnvioDaLeva'
import { IniciarEnvioDaLeva } from './IniciarEnvioDaLeva'
import { ListarMeusDocumentos } from './ListarMeusDocumentos'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const REVISOR = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'

/**
 * Task 105: a vaga única da segunda leva do exemplo é o FGTS de quem tem carteira assinada (sem estado civil, sem
 * certidão). O extrato do informal passou para a primeira leva, que o app não mostra vazia.
 */
const FGTS = {
	tipo: TipoDocumento.FGTS,
	nomeArquivo: 'fgts.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 120_000,
}

async function montar(renda: TipoRenda | null = TipoRenda.FORMAL, comNegociacao = true) {
	await truncar(['evento_auditoria', 'notificacao', 'regra_operacional'])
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

	it('a vaga do FGTS da negociação ativa', async () => {
		expect(await listar()).toEqual({
			itens: [
				{
					tipo: TipoDocumento.FGTS,
					situacao: SituacaoDoDocumentoNoApp.FALTA,
					documentoId: null,
					enviaPeloApp: true,
				},
			],
			consulta: false,
		})
	})

	it('renda não declarada: a lista vazia, sem erro', async () => {
		m = await montar(null)
		expect(await listar()).toEqual({ itens: [], consulta: false })
	})

	/** Task 119 (D-4): quem nunca teve negociação consulta o que mandou na pré-aprovação. */
	it('nunca teve negociação: 200 com os documentos da pré-aprovação, em consulta', async () => {
		m = await montar(TipoRenda.FORMAL, false)
		const enviado = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: null,
			tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'conta.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 10,
			anexadoPor: null,
			tentativa: 1,
		})
		enviado.confirmarEnvio()
		await m.documentos.save(enviado)
		expect(await listar()).toEqual({
			itens: [
				{
					tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
					situacao: SituacaoDoDocumentoNoApp.EM_REVISAO,
					documentoId: enviado.id.value,
					enviaPeloApp: false,
				},
			],
			consulta: true,
		})
	})

	it('nunca teve negociação: o contracheque devolvido e já reenviado aparece só como o reenvio, em revisão', async () => {
		m = await montar(TipoRenda.FORMAL, false)
		const novo = () =>
			Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: null,
				tipo: TipoDocumento.CONTRACHEQUE,
				origem: OrigemDocumento.APP,
				nomeArquivo: 'holerite.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 10,
				anexadoPor: null,
				tentativa: 1,
			})
		const devolvido = novo()
		devolvido.confirmarEnvio()
		devolvido.devolver(REVISOR, 'ilegível')
		await m.documentos.save(devolvido)
		await Bun.sleep(5)
		const reenvio = novo()
		reenvio.confirmarEnvio()
		await m.documentos.save(reenvio)
		expect(await listar()).toEqual({
			itens: [
				{
					tipo: TipoDocumento.CONTRACHEQUE,
					situacao: SituacaoDoDocumentoNoApp.EM_REVISAO,
					documentoId: reenvio.id.value,
					enviaPeloApp: false,
				},
			],
			consulta: true,
		})
	})

	/** O reenvio só fecha a devolução quando chega à revisão (`REENVIO` de `devolucoesEmAberto`): o envio não confirmado e o abandonado não. */
	for (const fim of ['ENVIANDO', 'ABANDONADO'] as const)
		it(`nunca teve negociação: o reenvio ${fim} não fecha a devolução, e o devolvido segue na vaga`, async () => {
			m = await montar(TipoRenda.FORMAL, false)
			const novo = () =>
				Documento.criar({
					clienteId: CLIENTE,
					negociacaoId: null,
					tipo: TipoDocumento.CONTRACHEQUE,
					origem: OrigemDocumento.APP,
					nomeArquivo: 'holerite.pdf',
					contentType: 'application/pdf',
					tamanhoBytes: 10,
					anexadoPor: null,
					tentativa: 1,
				})
			const devolvido = novo()
			devolvido.confirmarEnvio()
			devolvido.devolver(REVISOR, 'ilegível')
			await m.documentos.save(devolvido)
			await Bun.sleep(5)
			const reenvio = novo()
			if (fim === 'ABANDONADO') reenvio.abandonar()
			await m.documentos.save(reenvio)
			expect(await listar()).toEqual({
				itens: [
					{
						tipo: TipoDocumento.CONTRACHEQUE,
						situacao: SituacaoDoDocumentoNoApp.DEVOLVIDO,
						documentoId: devolvido.id.value,
						enviaPeloApp: false,
					},
				],
				consulta: true,
			})
		})

	it('nunca teve negociação e não mandou nada: 200 com a lista vazia, em consulta', async () => {
		m = await montar(TipoRenda.FORMAL, false)
		expect(await listar()).toEqual({ itens: [], consulta: true })
	})

	/** Review da #302: o `/meus-documentos` segue a mesma regra do `/negociacao`, a última não cancelada. */
	it('a negociação com o imóvel entregue segue com a lista, sem consulta', async () => {
		const n = (await m.negociacoes.findById(m.negociacaoId))!
		n.avancar(30)
		n.assinarContrato({ vgv: '180000', comissaoPercentual: null, em: new Date() })
		n.avancar(30)
		await m.negociacoes.save(n)
		const saida = await listar()
		expect(saida.itens.length).toBeGreaterThan(0)
		expect(saida.consulta).toBe(false)
	})

	/** Task 119, D-14 (opção b do P.O.): a cancelada também vê a consulta, e não o 404. */
	it('só negociação cancelada: 200 com a consulta da pré-aprovação', async () => {
		const cancelada = (await m.negociacoes.findById(m.negociacaoId))!
		cancelada.cancelar('cliente desistiu', 30)
		await m.negociacoes.save(cancelada)
		expect(await listar()).toEqual({ itens: [], consulta: true })
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(await erroDe(listar({}))).toMatchObject({ code: 'NAO_AUTENTICADO' })
	})
})

/**
 * Documentos que o corretor anexou nesta negociação e o revisor devolveu, todos anexados antes de qualquer devolução:
 * um anexado depois da devolução seria o reenvio dela e a fecharia (`devolucoesEmAberto`).
 */
async function devolvidosNa(m: Awaited<ReturnType<typeof montar>>, tipo: TipoDocumento, quantos = 1) {
	const docs = Array.from({ length: quantos }, () =>
		Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: m.negociacaoId,
			tipo,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'do-corretor.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 10,
			anexadoPor: CORRETOR,
			tentativa: 1,
		}),
	)
	for (const d of docs) await m.documentos.save(d)
	// a devolução depois do último anexo, no relógio do Mock (que dá a cada `save` 1 ms a mais)
	await Bun.sleep(5)
	for (const d of docs) {
		d.confirmarEnvio()
		d.devolver(REVISOR, 'ilegível')
		await m.documentos.save(d)
	}
	return docs
}

describe('POST /meus-documentos', () => {
	let m: Awaited<ReturnType<typeof montar>>
	beforeEach(async () => {
		m = await montar()
	})
	const iniciar = (
		entrada: { tipo: TipoDocumento; nomeArquivo: string; contentType: string; tamanhoBytes: number } = FGTS,
	) =>
		new IniciarEnvioDaLeva(m.documentos, m.negociacoes, m.clientes, m.storage).execute(entrada, {
			clienteId: CLIENTE,
		})

	it('o FGTS pedido: a intenção nasce do app, na negociação, sem quem anexou', async () => {
		const { documentoId, uploadUrl } = await iniciar()
		const doc = await m.documentos.findById(documentoId)
		expect(uploadUrl).toBeString()
		expect(doc?.origem).toBe(OrigemDocumento.APP)
		expect(doc?.anexadoPor).toBeNull()
		expect(doc?.negociacaoId?.value).toBe(m.negociacaoId)
		expect((await eventosDe('iniciar_envio_da_leva'))[0]?.dados).toEqual({
			tipo: 'FGTS',
			situacao: 'ENVIANDO',
			retomada: false,
		})
	})

	it('o mesmo arquivo de novo retoma a mesma intenção; outro arquivo abandona a presa', async () => {
		const primeiro = await iniciar()
		expect((await iniciar()).documentoId).toBe(primeiro.documentoId)
		const outro = await iniciar({ ...FGTS, nomeArquivo: 'outro.pdf' })
		expect(outro.documentoId).not.toBe(primeiro.documentoId)
		expect((await m.documentos.findById(primeiro.documentoId))?.situacao).toBe(SituacaoDocumento.ABANDONADO)
		expect((await eventosDe('iniciar_envio_da_leva')).map(e => [e.dados.situacao, e.dados.retomada])).toEqual(
			[
				['ENVIANDO', false],
				['ENVIANDO', true],
				['ABANDONADO', false],
				['ENVIANDO', false],
			],
		)
	})

	it('tipo que a leva não pede: TIPO_NAO_EXIGIDO', async () => {
		m = await montar(TipoRenda.INFORMAL)
		expect(await erroDe(iniciar())).toMatchObject({ code: 'TIPO_NAO_EXIGIDO' })
	})

	it('a vaga já preenchida: TIPO_NAO_EXIGIDO', async () => {
		const { documentoId } = await iniciar()
		const doc = await m.documentos.findById(documentoId)
		doc?.confirmarEnvio()
		if (doc) await m.documentos.save(doc)
		expect(await erroDe(iniciar({ ...FGTS, nomeArquivo: 'segundo.pdf' }))).toMatchObject({
			code: 'TIPO_NAO_EXIGIDO',
		})
	})

	it('o envio preso do corretor na mesma vaga não é abandonado: DOCUMENTO_JA_ANEXADO (R7)', async () => {
		await m.documentos.save(
			Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: m.negociacaoId,
				tipo: TipoDocumento.FGTS,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'do-corretor.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 10,
				anexadoPor: CORRETOR,
				tentativa: 1,
			}),
		)
		expect(await erroDe(iniciar())).toMatchObject({ code: 'DOCUMENTO_JA_ANEXADO' })
	})

	it('o devolvido da primeira leva se reenvia; a tentativa conta a anterior', async () => {
		m = await montar(TipoRenda.FORMAL)
		await devolvidosNa(m, TipoDocumento.COMPROVANTE_RESIDENCIA)
		const { documentoId } = await iniciar({ ...FGTS, tipo: TipoDocumento.COMPROVANTE_RESIDENCIA })
		expect((await m.documentos.findById(documentoId))?.tentativa).toBe(2)
	})

	it('o RG devolvido volta pelo corretor: ENVIO_PELO_CORRETOR (ruling I8)', async () => {
		m = await montar(TipoRenda.FORMAL)
		await devolvidosNa(m, TipoDocumento.RG_CPF)
		expect(await erroDe(iniciar({ ...FGTS, tipo: TipoDocumento.RG_CPF }))).toMatchObject({
			code: 'ENVIO_PELO_CORRETOR',
		})
		expect(await eventosDe('iniciar_envio_da_leva')).toEqual([])
	})

	it('os dois contracheques devolvidos: dois envios seguidos ocupam as duas vagas, sem abandono (I1)', async () => {
		m = await montar(TipoRenda.FORMAL)
		await devolvidosNa(m, TipoDocumento.CONTRACHEQUE, 2)
		const contracheque = { ...FGTS, tipo: TipoDocumento.CONTRACHEQUE }
		const um = await iniciar({ ...contracheque, nomeArquivo: 'um.pdf' })
		const dois = await iniciar({ ...contracheque, nomeArquivo: 'dois.pdf' })
		expect(dois.documentoId).not.toBe(um.documentoId)
		expect((await m.documentos.findById(um.documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
		// o terceiro arquivo, com as duas vagas em envio pelo app, troca só o mais antigo
		const tres = await iniciar({ ...contracheque, nomeArquivo: 'tres.pdf' })
		expect((await m.documentos.findById(um.documentoId))?.situacao).toBe(SituacaoDocumento.ABANDONADO)
		expect((await m.documentos.findById(dois.documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
		expect((await m.documentos.findById(tres.documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	it('o arquivo acima do limite salvo na G05: ARQUIVO_ACIMA_DO_LIMITE, com o limite, sem gravar', async () => {
		await db.insert(regraOperacional).values({ tamanhoMaximoMb: 1 })
		expect(await erroDe(iniciar({ ...FGTS, tamanhoBytes: 2 * 1024 * 1024 }))).toMatchObject({
			code: 'ARQUIVO_ACIMA_DO_LIMITE',
			details: { limiteMb: 1 },
			// na resposta HTTP, para o app escrever "até 1 MB" pelo limite que vale (I3 da revisão do plano)
			publicDetails: { limiteMb: '1' },
		})
		expect(await m.documentos.findDoCliente(CLIENTE)).toEqual([])
	})

	it('sem negociação ativa: NEGOCIACAO_NAO_ENCONTRADA', async () => {
		m = await montar(TipoRenda.INFORMAL, false)
		expect(await erroDe(iniciar())).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(
			await erroDe(
				new IniciarEnvioDaLeva(m.documentos, m.negociacoes, m.clientes, m.storage).execute(FGTS, {}),
			),
		).toMatchObject({ code: 'NAO_AUTENTICADO' })
	})
})

describe('POST /meus-documentos/:id/confirmar', () => {
	let m: Awaited<ReturnType<typeof montar>>
	let id: string
	beforeEach(async () => {
		m = await montar()
		id = (
			await new IniciarEnvioDaLeva(m.documentos, m.negociacoes, m.clientes, m.storage).execute(FGTS, {
				clienteId: CLIENTE,
			})
		).documentoId
	})
	const confirmar = (clienteId = CLIENTE) =>
		new ConfirmarEnvioDaLeva(m.documentos, m.negociacoes, m.storage).execute({ id }, { clienteId })
	const enviarArquivo = () =>
		m.storage.enviados.set(`documento/${id}`, {
			bytes: new Uint8Array(120_000),
			contentType: 'application/pdf',
		})

	it('sem o arquivo no storage: DOCUMENTO_NAO_ENVIADO', async () => {
		expect(await erroDe(confirmar())).toMatchObject({ code: 'DOCUMENTO_NAO_ENVIADO' })
	})

	it('confirma uma vez; a repetição não muda nada e fica marcada', async () => {
		enviarArquivo()
		expect(await confirmar()).toEqual({ situacao: SituacaoDocumento.AGUARDANDO_REVISAO })
		expect(await confirmar()).toEqual({ situacao: SituacaoDocumento.AGUARDANDO_REVISAO })
		expect((await eventosDe('confirmar_documento_da_leva')).map(e => e.dados.retomada)).toEqual([false, true])
	})

	it('o envio abandonado antes da confirmação: ENVIO_ABANDONADO, e nada muda (I2)', async () => {
		enviarArquivo()
		const doc = await m.documentos.findById(id)
		doc?.abandonar()
		if (doc) await m.documentos.save(doc)
		expect(await erroDe(confirmar())).toMatchObject({ code: 'ENVIO_ABANDONADO' })
		expect((await m.documentos.findById(id))?.situacao).toBe(SituacaoDocumento.ABANDONADO)
		expect(await eventosDe('confirmar_documento_da_leva')).toEqual([])
	})

	it('a negociação encerrou no meio: NEGOCIACAO_NAO_ENCONTRADA, e o documento não entra em revisão', async () => {
		enviarArquivo()
		const negociacao = await m.negociacoes.findAtivaDoCliente(CLIENTE)
		negociacao?.cancelar('desistiu', 30)
		if (negociacao) await m.negociacoes.save(negociacao)
		expect(await erroDe(confirmar())).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
		expect((await m.documentos.findById(id))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	it('o documento de outro cliente: DOCUMENTO_NAO_ENCONTRADO', async () => {
		enviarArquivo()
		expect(await erroDe(confirmar('1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'))).toMatchObject({
			code: 'DOCUMENTO_NAO_ENCONTRADO',
		})
	})

	it('o documento que o corretor anexou não se confirma por aqui: DOCUMENTO_NAO_ENCONTRADO', async () => {
		const [doCorretor] = await devolvidosNa(m, TipoDocumento.COMPROVANTE_RESIDENCIA)
		id = doCorretor?.id.value as string
		enviarArquivo()
		expect(await erroDe(confirmar())).toMatchObject({ code: 'DOCUMENTO_NAO_ENCONTRADO' })
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(
			await erroDe(new ConfirmarEnvioDaLeva(m.documentos, m.negociacoes, m.storage).execute({ id }, {})),
		).toMatchObject({ code: 'NAO_AUTENTICADO' })
	})
})
