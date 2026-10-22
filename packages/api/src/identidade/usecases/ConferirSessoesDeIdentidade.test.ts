import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { SessaoDeIdentidade } from '@identidade/entities'
import { INSTANCE_REGISTRY } from '@identidade/registry'
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import {
	type MockProvaDeVidaProvider,
	type ProvaDeVidaErrors,
	ProvaDeVidaProvider,
} from '@shared/provaDeVida'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { AplicarDecisaoDaIdentidade } from './AplicarDecisaoDaIdentidade'
import { ConferirSessoesDeIdentidade } from './ConferirSessoesDeIdentidade'

const SISTEMA = { sistema: true as const }
const MINUTO = 60 * 1000

describe('a rotina diária confere e apaga as sessões da Didit (task 29, frente 4, P12)', () => {
	let bed: TestBed
	let conferir: ConferirSessoesDeIdentidade
	let didit: MockProvaDeVidaProvider
	let sessoes: SessaoDeIdentidadeRepository
	let jornadas: JornadaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				INSTANCE_REGISTRY,
				// a decisão reavalia a pré-análise (task 106.5): os repositórios da escolha e dos fatos
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
		})
		// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
		bed.container.registerSingleton(DocumentoStorage as any, MockDocumentoStorage)
		conferir = bed.resolve(ConferirSessoesDeIdentidade)
		didit = bed.resolve(ProvaDeVidaProvider)
		sessoes = bed.resolve(SessaoDeIdentidadeRepository)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		didit.configurado = true
		didit.cenario = 'APROVADA'
		didit.falharAoApagar = false
		didit.apagadas.length = 0
		didit.falharAoApagarUsuario = false
		didit.usuariosApagados.length = 0
		const j = Jornada.create({ clienteId: CLIENTE_ID })
		j.liberadaSemConsulta()
		await jornadas.save(j)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	/**
	 * A sessão aberta no Mock (para a decisão dele achá-la), gravada com a hora no passado. O Mock reaproveita a sessão
	 * inacabada do mesmo `vendor_data`, como a Didit: cada sessão daqui abre com um id de mentira próprio.
	 */
	const sessaoAbertaHa = async (minutos: number) => {
		const { sessaoId } = await didit.abrirSessao({ clienteId: crypto.randomUUID(), cpf: '52998224725' })
		await sessoes.save(
			SessaoDeIdentidade.abrir({
				clienteId: CLIENTE_ID,
				sessaoDidit: sessaoId,
				consentimentoVersao: TERMOS_VIGENTES,
				agora: new Date(Date.now() - minutos * MINUTO),
			}),
		)
		return sessaoId
	}
	const sessaoDecididaSemApagar = async () => {
		const s = SessaoDeIdentidade.abrir({
			clienteId: CLIENTE_ID,
			sessaoDidit: `ja-decidida-${crypto.randomUUID()}`,
			consentimentoVersao: TERMOS_VIGENTES,
			agora: new Date(Date.now() - 3 * 60 * MINUTO),
		})
		s.decidir(
			{
				status: 'RECUSADA',
				resultado: 'ROSTO_NAO_CONFIRMADO',
				etapas: { documento: null, vida: null, rosto: null },
			},
			new Date(Date.now() - 2 * 60 * MINUTO),
		)
		await sessoes.save(s)
		return s.sessaoDidit
	}

	it('sem a Didit configurada, não faz nada', async () => {
		await sessaoDecididaSemApagar()
		didit.configurado = false
		expect(await conferir.execute({ agora: new Date() }, SISTEMA)).toEqual({
			decididas: 0,
			apagadas: 0,
			falhas: 0,
		})
		expect(didit.apagadas).toEqual([])
	})

	it('decide a sessão parada há mais de uma hora e apaga as decididas que ficaram na Didit (P12)', async () => {
		const parada = await sessaoAbertaHa(2 * 60)
		const pendente = await sessaoDecididaSemApagar()
		const recente = await sessaoAbertaHa(10)
		const r = await conferir.execute({ agora: new Date() }, SISTEMA)
		expect(r).toEqual({ decididas: 1, apagadas: 1, falhas: 0 })
		expect((await sessoes.findBySessaoDidit(parada))?.decidida).toBe(true)
		expect((await sessoes.findBySessaoDidit(recente))?.decidida).toBe(false)
		expect((await sessoes.findBySessaoDidit(pendente))?.pendenteDeApagar).toBe(false)
		expect(didit.apagadas.sort()).toEqual([parada, pendente].sort())
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
	})

	it('a sessão expirada na Didit (o cliente que fechou o app) também sai de lá', async () => {
		const parada = await sessaoAbertaHa(2 * 60)
		didit.cenario = 'EXPIRADA'
		expect(await conferir.execute({ agora: new Date() }, SISTEMA)).toEqual({
			decididas: 1,
			apagadas: 0,
			falhas: 0,
		})
		expect(didit.apagadas).toEqual([parada])
		expect((await sessoes.findBySessaoDidit(parada))?.situacao).toBe('EXPIRADA')
	})

	it('a sessão que a Didit ainda não decidiu fica para amanhã, sem contar falha', async () => {
		await sessaoAbertaHa(2 * 60)
		didit.cenario = 'EM_ANDAMENTO'
		expect(await conferir.execute({ agora: new Date() }, SISTEMA)).toEqual({
			decididas: 0,
			apagadas: 0,
			falhas: 0,
		})
	})

	it('a exclusão que falha conta como falha e fica para amanhã', async () => {
		const pendente = await sessaoDecididaSemApagar()
		didit.falharAoApagar = true
		expect((await conferir.execute({ agora: new Date() }, SISTEMA)).falhas).toBe(1)
		expect((await sessoes.findBySessaoDidit(pendente))?.pendenteDeApagar).toBe(true)
	})

	it('só a rotina roda: sem o contexto de sistema, NAO_AUTENTICADO', async () => {
		const erro = await conferir.execute({ agora: new Date() }, { clienteId: CLIENTE_ID }).catch(e => e)
		expect(erro.code).toBe('NAO_AUTENTICADO')
	})

	/** Review do Codex na #300: cada rodada leva as que esperam há mais tempo desde a última ida à Didit. */
	it('a sessão que não decidiu vai para o fim da fila: a rodada seguinte pega a outra', async () => {
		const velha = await sessaoAbertaHa(3 * 60)
		const nova = await sessaoAbertaHa(2 * 60)
		didit.cenario = 'EM_ANDAMENTO'
		const consultadas: string[] = []
		const decisao = didit.decisao.bind(didit)
		didit.decisao = async id => {
			consultadas.push(id)
			return decisao(id)
		}
		try {
			await conferir.execute({ agora: new Date(), porRodada: 1 }, SISTEMA)
			await conferir.execute({ agora: new Date(), porRodada: 1 }, SISTEMA)
		} finally {
			didit.decisao = decisao
		}
		expect(consultadas).toEqual([velha, nova])
	})

	it('a exclusão que falha vai para o fim da fila: a rodada seguinte tenta a outra', async () => {
		const primeira = await sessaoDecididaSemApagar()
		const segunda = await sessaoDecididaSemApagar()
		const tentadas: string[] = []
		const apagar = didit.apagarSessao.bind(didit)
		didit.apagarSessao = async id => {
			tentadas.push(id)
			return apagar(id)
		}
		didit.falharAoApagar = true
		try {
			await conferir.execute({ agora: new Date(), porRodada: 1 }, SISTEMA)
			await conferir.execute({ agora: new Date(), porRodada: 1 }, SISTEMA)
		} finally {
			didit.apagarSessao = apagar
		}
		expect(tentadas).toEqual([primeira, segunda])
	})

	/** Review do Codex na #300: a Didit que trava não come o prazo do `pg_net` (60 s) da rotina inteira. */
	it('a Didit fora do ar para a rodada na primeira falha: o resto fica para amanhã', async () => {
		await sessaoAbertaHa(4 * 60)
		await sessaoAbertaHa(3 * 60)
		await sessaoAbertaHa(2 * 60)
		await sessaoDecididaSemApagar()
		await sessaoDecididaSemApagar()
		didit.cenario = 'INDISPONIVEL'
		didit.falharAoApagar = true
		const antes = didit.consultas
		const tentadas: string[] = []
		const apagar = didit.apagarSessao.bind(didit)
		didit.apagarSessao = async id => {
			tentadas.push(id)
			return apagar(id)
		}
		try {
			expect((await conferir.execute({ agora: new Date() }, SISTEMA)).falhas).toBe(2)
		} finally {
			didit.apagarSessao = apagar
		}
		expect(didit.consultas - antes).toBe(1)
		expect(tentadas).toHaveLength(1)
	})

	it('a rodada para quando o orçamento de tempo acaba, sem começar outra ida à Didit', async () => {
		await sessaoAbertaHa(3 * 60)
		await sessaoAbertaHa(2 * 60)
		await sessaoDecididaSemApagar()
		didit.cenario = 'EM_ANDAMENTO'
		const antes = didit.consultas
		let relogio = 0
		const original = conferir.relogioMs
		// cada leitura do relógio passa 15 s: a primeira ida cabe, a segunda já não
		conferir.relogioMs = () => {
			relogio += 15_000
			return relogio
		}
		try {
			await conferir.execute({ agora: new Date() }, SISTEMA)
		} finally {
			conferir.relogioMs = original
		}
		expect(didit.consultas - antes).toBe(1)
		expect(didit.apagadas).toEqual([])
	})

	/** Review do Codex na #300: a falha do banco depois de a Didit apagar não para as outras. */
	it('apagada na Didit e o banco falha ao registrar: conta falha e segue com as outras', async () => {
		const primeira = await sessaoDecididaSemApagar()
		const segunda = await sessaoDecididaSemApagar()
		const ler = sessoes.findBySessaoDiditForUpdate.bind(sessoes)
		sessoes.findBySessaoDiditForUpdate = async (id, tx) => {
			if (id === primeira) throw new Error('o banco caiu')
			return ler(id, tx)
		}
		try {
			expect(await conferir.execute({ agora: new Date() }, SISTEMA)).toEqual({
				decididas: 0,
				apagadas: 1,
				falhas: 1,
			})
		} finally {
			sessoes.findBySessaoDiditForUpdate = ler
		}
		expect((await sessoes.findBySessaoDidit(segunda))?.pendenteDeApagar).toBe(false)
		// a próxima rodada repete a exclusão (o 404 da Didit é sucesso) e registra
		expect((await sessoes.findBySessaoDidit(primeira))?.pendenteDeApagar).toBe(true)
	})

	/** Placar da #300: a aplicação que falha numa sessão não para a rodada, ao contrário da Didit fora do ar. */
	it('a aplicação da decisão que falha numa sessão: conta falha e segue com as outras', async () => {
		const primeira = await sessaoAbertaHa(3 * 60)
		const segunda = await sessaoAbertaHa(2 * 60)
		const aplicar = AplicarDecisaoDaIdentidade.prototype.execute
		AplicarDecisaoDaIdentidade.prototype.execute = async function (
			this: AplicarDecisaoDaIdentidade,
			...args: Parameters<typeof aplicar>
		) {
			if ((args[0] as { sessaoDidit: string }).sessaoDidit === primeira) throw new Error('o banco caiu')
			return aplicar.apply(this, args)
		}
		try {
			expect(await conferir.execute({ agora: new Date() }, SISTEMA)).toEqual({
				decididas: 1,
				apagadas: 0,
				falhas: 1,
			})
		} finally {
			AplicarDecisaoDaIdentidade.prototype.execute = aplicar
		}
		expect((await sessoes.findBySessaoDidit(primeira))?.decidida).toBe(false)
		expect((await sessoes.findBySessaoDidit(segunda))?.decidida).toBe(true)
	})

	it('a sessão em que a Didit estava fora do ar vai para o fim da fila (consultada_em)', async () => {
		const primeira = await sessaoAbertaHa(3 * 60)
		const segunda = await sessaoAbertaHa(2 * 60)
		const consultadas: string[] = []
		const decisao = didit.decisao.bind(didit)
		didit.decisao = async id => {
			consultadas.push(id)
			return decisao(id)
		}
		try {
			didit.cenario = 'INDISPONIVEL'
			await conferir.execute({ agora: new Date() }, SISTEMA)
			didit.cenario = 'EM_ANDAMENTO'
			await conferir.execute({ agora: new Date(), porRodada: 1 }, SISTEMA)
		} finally {
			didit.decisao = decisao
		}
		expect(consultadas).toEqual([primeira, segunda])
	})

	/**
	 * Revisor da #300: três sessões que a Didit não conhece (404: aberta com a chave de teste, apagada no console) e uma
	 * nova. O 404 é da sessão, não da Didit: a rodada segue, e a nova é decidida já na primeira.
	 */
	it('o 404 de uma sessão não para a rodada: as presas ficam para o fim e a nova é decidida', async () => {
		const presas = [await sessaoAbertaHa(5 * 60), await sessaoAbertaHa(4 * 60), await sessaoAbertaHa(3 * 60)]
		const nova = await sessaoAbertaHa(2 * 60)
		const decisao = didit.decisao.bind(didit)
		didit.decisao = async id => {
			if (presas.includes(id))
				throw new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_INDISPONIVEL', {
					etapa: 'decisao',
					status: 404,
				})
			return decisao(id)
		}
		try {
			expect(await conferir.execute({ agora: new Date() }, SISTEMA)).toEqual({
				decididas: 1,
				apagadas: 0,
				falhas: 3,
			})
		} finally {
			didit.decisao = decisao
		}
		expect((await sessoes.findBySessaoDidit(nova))?.decidida).toBe(true)
	})

	/** Revisor da #300: a sessão sai da Didit, e o User do `vendor_data` (nome e nascimento do documento) também. */
	it('a exclusão apaga a sessão e o User do cliente na Didit', async () => {
		const pendente = await sessaoDecididaSemApagar()
		expect((await conferir.execute({ agora: new Date() }, SISTEMA)).apagadas).toBe(1)
		expect(didit.apagadas).toEqual([pendente])
		expect(didit.usuariosApagados).toEqual([CLIENTE_ID])
		expect((await sessoes.findBySessaoDidit(pendente))?.pendenteDeApagar).toBe(false)
	})

	it('o User que não sai da Didit deixa a sessão pendente, e a rodada seguinte tenta os dois de novo', async () => {
		const pendente = await sessaoDecididaSemApagar()
		didit.falharAoApagarUsuario = true
		expect((await conferir.execute({ agora: new Date() }, SISTEMA)).falhas).toBe(1)
		expect((await sessoes.findBySessaoDidit(pendente))?.pendenteDeApagar).toBe(true)
		didit.falharAoApagarUsuario = false
		expect((await conferir.execute({ agora: new Date() }, SISTEMA)).apagadas).toBe(1)
		expect(didit.usuariosApagados).toEqual([CLIENTE_ID])
		expect((await sessoes.findBySessaoDidit(pendente))?.pendenteDeApagar).toBe(false)
	})
})
