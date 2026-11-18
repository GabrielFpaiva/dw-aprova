import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { RendaDeclarada } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { type MockProvaDeVidaProvider, ProvaDeVidaProvider } from '@shared/provaDeVida'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, CORRETOR_ID, semearCliente, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ObterJornada } from './ObterJornada'

describe('ObterJornada', () => {
	let testBed: TestBed
	let repository: JornadaRepository
	let obterJornada: ObterJornada
	let provaDeVida: MockProvaDeVidaProvider

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, DOCUMENTO_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(JornadaRepository)
		obterJornada = testBed.resolve(ObterJornada)
		provaDeVida = testBed.resolve(ProvaDeVidaProvider)
	})

	/** O cliente com nome e telefone: sem eles, toda tela é a do contato (task 119, D-2). */
	const semearClienteComContato = async () => {
		await semearCliente()
		const clientes = testBed.resolve<ClienteRepository>(ClienteRepository)
		const cliente = await clientes.findById(CLIENTE_ID)
		if (!cliente) throw new Error('cliente do cenário não semeado')
		cliente.informarDados({ nome: 'Maria da Silva', telefone: '83998765432' })
		await clientes.save(cliente)
	}

	beforeEach(async () => {
		await testBed.reset()
		await semearClienteComContato()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/**
	 * A identidade vem do token, e o usecase recusa quem não tem: sem isso, `clienteId` na
	 * query devolveria a jornada de qualquer CPF a quem soubesse o CPF.
	 */
	it('recusa quem chega sem token de cliente', async () => {
		const { error } = await tryCatchAsync(() => obterJornada.execute({}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('ignora clienteId mandado na entrada', async () => {
		await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))

		const { error } = await tryCatchAsync(() => obterJornada.execute({ clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('erra quando o cliente não tem jornada', async () => {
		const { error } = await tryCatchAsync(() => obterJornada.execute({}, { clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('JORNADA_NAO_ENCONTRADA')
	})

	it('devolve estado e tela de quem acabou de informar o CPF', async () => {
		await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.estado).toBe(EstadoJornada.CPF_INFORMADO)
		expect(out.telaAtual).toBe(TelaId.ANALISANDO)
		expect(out.tipoRenda).toBeNull()
		expect(out.documentosEnviados).toBe(0)
		// sem renda declarada, a entrada ainda não pede nada
		expect(out.documentosExigidos).toBe(0)
	})

	// task 106 (D-4, C-D5): o app só mostra o campo e o pedido do estado civil quando a chave vem na resposta
	it('estadoCivil: nulo até o cliente declarar, e cada valor do enum sai como está', async () => {
		await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))
		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })
		expect('estadoCivil' in out).toBe(true)
		expect(out.estadoCivil).toBeNull()

		const clientes = testBed.resolve<ClienteRepository>(ClienteRepository)
		for (const estado of Object.values(EstadoCivil)) {
			const cliente = await clientes.findById(CLIENTE_ID)
			if (!cliente) throw new Error('cliente do cenário não semeado')
			cliente.declararEstadoCivil(estado)
			await clientes.save(cliente)
			expect((await obterJornada.execute({}, { clienteId: CLIENTE_ID })).estadoCivil).toBe(estado)
		}
	})

	const comRenda = async (tipo: TipoRenda) => {
		const clientes = testBed.resolve<ClienteRepository>(ClienteRepository)
		const cliente = await clientes.findById(CLIENTE_ID)
		if (!cliente) throw new Error('cliente do cenário não semeado')
		cliente.declararRenda(RendaDeclarada.criar({ tipo }))
		await clientes.save(cliente)
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.rendaInformada(tipo)
		return jornada
	}

	// task 105: o informal manda o extrato pela entrada (a 05D da #306), e o app escolhe o passo por `faltamDaRenda`
	it('o informal: documentosExigidos 1, falta o extrato, e segue no passo dos documentos ao escolher a renda', async () => {
		await repository.save(await comRenda(TipoRenda.INFORMAL))

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.tipoRenda).toBe(TipoRenda.INFORMAL)
		expect(out.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		expect(out.documentosExigidos).toBe(1)
		expect(out.faltamDaRenda).toEqual([{ tipo: TipoDocumento.EXTRATO_BANCARIO, faltam: 1 }])
		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_CLT)
	})

	it('o formal: documentosExigidos 2, e com 1 continua na lista de contracheques', async () => {
		const jornada = await comRenda(TipoRenda.FORMAL)
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.documentosExigidos).toBe(2)
		expect(out.documentosEnviados).toBe(1)
		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_CLT)
	})

	/**
	 * Task 85 (reunião de 08/10): com a pré-aprovação em análise, o app leva o cliente a explorar os
	 * imóveis, e o `estado` diz o que mostrar como aviso. Antes, a tela era a 05G, sem saída.
	 */
	/**
	 * Review da #217 (Codex, P2) mandava explorar com os dois contracheques, porque ninguém chamava
	 * `enviarParaAnalise()`. Desde a frente 4 o app manda para a análise (`POST /jornada/analise`) depois do
	 * comprovante: a jornada segue na 05C, e o app acha o sub-passo pelos campos do GET /jornada.
	 */
	it('com os dois contracheques enviados, segue na 05C, com o estado e a contagem', async () => {
		const jornada = await comRenda(TipoRenda.FORMAL)
		jornada.registrarDocumentoDeRenda()
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(out.documentosEnviados).toBe(2)
		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_CLT)
	})

	it('com a pré-aprovação em análise, manda explorar e diz o estado para o aviso', async () => {
		await repository.save(
			Jornada.restore({
				id: '5b6c7d8e-9f01-4a23-b456-789abcdef012',
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 2,
			}),
		)

		const out = await obterJornada.execute({}, { clienteId: CLIENTE_ID })

		expect(out.estado).toBe(EstadoJornada.EM_ANALISE)
		expect(out.telaAtual).toBe(TelaId.EXPLORAR)
	})

	// task 119 (D-2, C-D1): a conta que já existe, sem nome ou sem telefone, cai no contato na próxima abertura
	it('sem nome ou sem telefone no cadastro, a tela do contato, com o estado de verdade', async () => {
		await repository.save(
			Jornada.restore({
				id: '5b6c7d8e-9f01-4a23-b456-789abcdef012',
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 2,
			}),
		)
		const clientes = testBed.resolve<ClienteRepository>(ClienteRepository)
		for (const contato of [
			{ nome: '', telefone: '83998765432' },
			{ nome: 'Maria da Silva', telefone: '   ' },
		]) {
			const cliente = await clientes.findById(CLIENTE_ID)
			if (!cliente) throw new Error('cliente do cenário não semeado')
			cliente.informarDados(contato)
			await clientes.save(cliente)
			expect(await obterJornada.execute({}, { clienteId: CLIENTE_ID })).toMatchObject({
				estado: EstadoJornada.EM_ANALISE,
				telaAtual: TelaId.DADOS_DE_CONTATO,
			})
		}
	})

	describe('sem a identidade ligada (task 29, frente 4)', () => {
		afterEach(() => {
			provaDeVida.configurado = true
		})

		it('quem espera a identidade fica no explorar, com o estado de verdade', async () => {
			for (const preparar of [
				(j: Jornada) => j.liberadaSemConsulta(),
				(j: Jornada) => {
					j.liberadaSemConsulta()
					j.documentoEnviado()
				},
				(j: Jornada) => {
					j.liberadaSemConsulta()
					j.identidadeDecidida(false)
				},
			]) {
				await testBed.reset()
				await semearClienteComContato()
				const j = Jornada.create({ clienteId: CLIENTE_ID })
				preparar(j)
				await repository.save(j)
				provaDeVida.configurado = false
				expect(await obterJornada.execute({}, { clienteId: CLIENTE_ID })).toMatchObject({
					estado: j.estado,
					telaAtual: TelaId.EXPLORAR,
				})
			}
		})

		it('com a identidade ligada, a mesma jornada abre a 04A', async () => {
			const j = Jornada.create({ clienteId: CLIENTE_ID })
			j.liberadaSemConsulta()
			await repository.save(j)
			expect((await obterJornada.execute({}, { clienteId: CLIENTE_ID })).telaAtual).toBe(
				TelaId.IDENTIDADE_INTRO,
			)
		})

		it('sem a identidade ligada, o que não espera a identidade segue na própria tela', async () => {
			await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))
			provaDeVida.configurado = false
			expect((await obterJornada.execute({}, { clienteId: CLIENTE_ID })).telaAtual).toBe(TelaId.ANALISANDO)
		})
	})

	describe('o comprovante e os devolvidos da primeira leva do app (task 29, frente 4)', () => {
		const REVISOR = CORRETOR_ID
		let n = 0
		beforeEach(() => semearCorretores())
		const semearDocumento = async (d: {
			tipo: TipoDocumento
			situacao: SituacaoDocumento
			motivo?: string
		}) => {
			n++
			const revisado = d.situacao === SituacaoDocumento.APROVADO || d.situacao === SituacaoDocumento.DEVOLVIDO
			await testBed.resolve<DocumentoRepository>(DocumentoRepository).save(
				Documento.restore({
					id: crypto.randomUUID(),
					clienteId: CLIENTE_ID,
					negociacaoId: null,
					tipo: d.tipo,
					origem: OrigemDocumento.APP,
					situacao: d.situacao,
					nomeArquivo: 'a.pdf',
					contentType: 'application/pdf',
					tamanhoBytes: 10,
					tentativa: n,
					anexadoPor: null,
					revisadoPor: revisado ? REVISOR : null,
					revisadoEm: revisado ? new Date() : null,
					motivoDevolucao: d.situacao === SituacaoDocumento.DEVOLVIDO ? (d.motivo ?? 'Ilegível') : null,
					enviadoEm: new Date(Date.UTC(2026, 9, 19, 12, n)),
				}),
			)
		}
		const semearJornadaEm = async (estado: EstadoJornada, documentosEnviados: number) => {
			const cliente = await testBed.resolve<ClienteRepository>(ClienteRepository).findById(CLIENTE_ID)
			cliente?.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.FORMAL }))
			if (cliente) await testBed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
			await repository.save(
				Jornada.restore({ id: crypto.randomUUID(), clienteId: CLIENTE_ID, estado, documentosEnviados }),
			)
		}

		it('comprovante e devolvidos saem da primeira leva do app', async () => {
			await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
			await semearDocumento({
				tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
				situacao: SituacaoDocumento.AGUARDANDO_REVISAO,
			})
			await semearDocumento({
				tipo: TipoDocumento.CONTRACHEQUE,
				situacao: SituacaoDocumento.DEVOLVIDO,
				motivo: 'Cortado',
			})
			const r = await obterJornada.execute({}, { clienteId: CLIENTE_ID })
			expect(r.comprovanteEnviado).toBe(true)
			expect(r.devolvidos).toEqual([{ tipo: TipoDocumento.CONTRACHEQUE, motivo: 'Cortado' }])
		})

		it('o contracheque reenviado tira a devolução da lista (a 05I não volta em laço)', async () => {
			await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 1)
			await semearDocumento({ tipo: TipoDocumento.CONTRACHEQUE, situacao: SituacaoDocumento.APROVADO })
			await semearDocumento({
				tipo: TipoDocumento.CONTRACHEQUE,
				situacao: SituacaoDocumento.DEVOLVIDO,
				motivo: 'Cortado',
			})
			await semearDocumento({
				tipo: TipoDocumento.CONTRACHEQUE,
				situacao: SituacaoDocumento.AGUARDANDO_REVISAO,
			})
			expect((await obterJornada.execute({}, { clienteId: CLIENTE_ID })).devolvidos).toEqual([])
		})

		it('sem documento: comprovante falso e nenhum devolvido', async () => {
			await semearJornadaEm(EstadoJornada.TIPO_RENDA_ESCOLHIDO, 0)
			const r = await obterJornada.execute({}, { clienteId: CLIENTE_ID })
			expect(r.comprovanteEnviado).toBe(false)
			expect(r.devolvidos).toEqual([])
		})

		/** O Gabriel, sobre a #297: o app escolhe a 05C ou a 05D pelo tipo que falta (o contador não diz qual). */
		it('o que falta da renda, por tipo', async () => {
			await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 1)
			await semearDocumento({
				tipo: TipoDocumento.CONTRACHEQUE,
				situacao: SituacaoDocumento.AGUARDANDO_REVISAO,
			})
			expect((await obterJornada.execute({}, { clienteId: CLIENTE_ID })).faltamDaRenda).toEqual([
				{ tipo: TipoDocumento.CONTRACHEQUE, faltam: 1 },
			])
		})
	})
})
