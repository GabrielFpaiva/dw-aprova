import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { ConferirDocumentoDaPreAprovacao } from '@jornada/usecases/ConferirDocumentoDaPreAprovacao'
import { DevolverDocumentoDaPreAprovacao } from '@jornada/usecases/DevolverDocumentoDaPreAprovacao'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	acessoDocumento,
	cliente as clienteTable,
	negociacao as negociacaoTable,
	preAnalise as preAnaliseTable,
} from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { INSTANCE_REGISTRY as SOLICITACAO_REGISTRY } from '@solicitacao/registry'
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { AprovarSolicitacao, CancelarSolicitacao, RecusarSolicitacao } from '@solicitacao/usecases'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { AprovarDocumento } from './AprovarDocumento'
import { DevolverDocumento } from './DevolverDocumento'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

/**
 * A decisão do correspondente decide também a pré-aprovação e reavalia a pré-análise (task 106.5, E-8): os
 * repositórios da jornada, da pré-análise, da equipe e do processo entram no container.
 */
const REGISTRIES = [
	CLIENTE_REGISTRY,
	DOCUMENTO_REGISTRY,
	EQUIPE_REGISTRY,
	ESTOQUE_REGISTRY,
	FINANCIAMENTO_REGISTRY,
	JORNADA_REGISTRY,
	NEGOCIACAO_REGISTRY,
	PRE_ANALISE_REGISTRY,
	SOLICITACAO_REGISTRY,
	SHARED_REGISTRY,
]

describe('decisões concorrentes · Postgres', () => {
	let bed: TestBed
	let negociacaoId: string
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: REGISTRIES, tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		const unidade = await semearUnidade(crypto.randomUUID())
		negociacaoId = await semearNegociacao(unidade)
		await db
			.update(negociacaoTable)
			.set({ correspondenteId: CORRESPONDENTE_ID })
			.where(eq(negociacaoTable.id, negociacaoId))
	})
	afterAll(async () => {
		await bed.destroy()
	})

	it('aprovar e devolver não sobrescrevem a decisão vencedora', async () => {
		const repo = bed.resolve<DocumentoRepository>(DocumentoRepository)
		const documento = Documento.criar({
			clienteId: CLIENTE_ID,
			negociacaoId,
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: CORRETOR_ID,
			tentativa: 1,
		})
		documento.confirmarEnvio()
		await repo.save(documento)
		const id = documento.id.value
		const resultados = await Promise.allSettled([
			bed.resolve<AprovarDocumento>(AprovarDocumento).execute({ id }, correspondente),
			bed.resolve<DevolverDocumento>(DevolverDocumento).execute({ id, motivo: 'ilegível' }, correspondente),
		])
		const ganhos = resultados.filter(r => r.status === 'fulfilled')
		expect(ganhos).toHaveLength(1)
		const perdas = resultados.filter(r => r.status === 'rejected')
		expect(perdas).toHaveLength(1)
		expect(perdas[0]?.reason.code).toBe('TRANSICAO_DE_DOCUMENTO_INVALIDA')
		const persistido = await repo.findById(id)
		expect(persistido?.situacao).toBe(ganhos[0]?.value.situacao)
		expect(persistido?.revisadoPor?.value).toBe(CORRESPONDENTE_ID)
	})

	for (const concorrente of ['aprovar', 'recusar', 'cancelar'] as const) {
		it(`aprovar vs ${concorrente}: uma decisão e concessão consistente`, async () => {
			const repo = bed.resolve<SolicitacaoRepository>(SolicitacaoRepository)
			const solicitacao = Solicitacao.criar({
				negociacaoId,
				tipo: TipoSolicitacao.LIBERACAO_DE_ACESSO,
				solicitanteId: CORRETOR_ID,
				motivo: 'conferir cadastro',
				unidadeNovaId: null,
			})
			await repo.save(solicitacao)
			const id = solicitacao.id.value
			const segunda = () =>
				concorrente === 'aprovar'
					? bed.resolve<AprovarSolicitacao>(AprovarSolicitacao).execute({ id }, gerente)
					: concorrente === 'recusar'
						? bed
								.resolve<RecusarSolicitacao>(RecusarSolicitacao)
								.execute({ id, motivo: 'sem necessidade' }, gerente)
						: bed.resolve<CancelarSolicitacao>(CancelarSolicitacao).execute({ id }, corretor)
			const resultados = await Promise.allSettled([
				bed.resolve<AprovarSolicitacao>(AprovarSolicitacao).execute({ id }, gerente),
				segunda(),
			])
			expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
			const perdas = resultados.filter(r => r.status === 'rejected')
			expect(perdas).toHaveLength(1)
			expect(perdas[0]?.reason.code).toBe('SOLICITACAO_JA_DECIDIDA')
			const persistido = await repo.findById(id)
			const concessoes = await db
				.select()
				.from(acessoDocumento)
				.where(eq(acessoDocumento.negociacaoId, negociacaoId))
			expect(concessoes).toHaveLength(persistido?.estado === EstadoSolicitacao.APROVADA ? 1 : 0)
		})
	}
})

/**
 * Task 106.5 (E-8, C-E8): o corretor da carteira (pré-aprovação) e o correspondente da pré-análise decidem o mesmo
 * documento do onboarding ao mesmo tempo. Sem negociação: o alcance do correspondente é só a pré-análise. As duas
 * travam o documento primeiro, então uma vale e a outra recebe a recusa; a jornada fica com o desfecho de quem valeu.
 */
describe('corretor e correspondente da pré-análise no mesmo documento · Postgres', () => {
	let bed: TestBed
	let leva: Documento[]
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: REGISTRIES, tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		await db.insert(clienteTable).values({
			id: CLIENTE_ID,
			cpf: '52998224725',
			corretorId: CORRETOR_ID,
			origem: 'APP',
			rendaTipo: 'FORMAL',
			email: 'cliente@exemplo.com',
		})
		await bed.resolve<JornadaRepository>(JornadaRepository).save(
			Jornada.restore({
				id: crypto.randomUUID(),
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 2,
			}),
		)
		const repo = bed.resolve<DocumentoRepository>(DocumentoRepository)
		leva = []
		for (const [i, tipo] of [
			TipoDocumento.RG_CPF,
			TipoDocumento.CONTRACHEQUE,
			TipoDocumento.CONTRACHEQUE,
			TipoDocumento.COMPROVANTE_RESIDENCIA,
		].entries()) {
			const d = Documento.criar({
				clienteId: CLIENTE_ID,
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
			await repo.save(d)
			leva.push(d)
		}
		await db.insert(preAnaliseTable).values({ clienteId: CLIENTE_ID, correspondenteId: CORRESPONDENTE_ID })
	})
	afterAll(async () => {
		await bed.destroy()
	})

	/** O corretor conferiu estes (o resto da leva, menos o disputado e, se pedido, mais um). */
	const conferir = async (quais: Documento[]) => {
		const repo = bed.resolve<DocumentoRepository>(DocumentoRepository)
		for (const d of quais) {
			const atual = (await repo.findById(d.id.value)) as Documento
			atual.conferirPeloCorretor(new Date())
			await repo.save(atual)
		}
	}
	const disputar = async (id: string) => {
		const resultados = await Promise.allSettled([
			bed
				.resolve<DevolverDocumentoDaPreAprovacao>(DevolverDocumentoDaPreAprovacao)
				.execute({ id, motivo: 'foto cortada' }, corretor),
			bed.resolve<AprovarDocumento>(AprovarDocumento).execute({ id }, correspondente),
		])
		const perdas = resultados.filter(r => r.status === 'rejected')
		return {
			ganhos: resultados.filter(r => r.status === 'fulfilled').length,
			codigos: perdas.map(r => (r as PromiseRejectedResult).reason.code as string),
			situacao: (await bed.resolve<DocumentoRepository>(DocumentoRepository).findById(id))?.situacao,
			estado: (await bed.resolve<JornadaRepository>(JornadaRepository).findByClienteId(CLIENTE_ID))?.estado,
		}
	}

	it('com outro documento ainda sem conferência, uma decisão vale, a outra recebe a recusa de transição', async () => {
		const [rg, cc1, cc2] = leva as [Documento, Documento, Documento, Documento]
		await conferir([rg, cc2])

		const r = await disputar(cc1.id.value)

		expect(r.ganhos).toBe(1)
		expect(r.codigos).toEqual(['TRANSICAO_DE_DOCUMENTO_INVALIDA'])
		expect([SituacaoDocumento.APROVADO, SituacaoDocumento.DEVOLVIDO]).toContain(
			r.situacao as SituacaoDocumento,
		)
		// ainda falta o corretor conferir o comprovante: nenhuma das duas decide a pré-aprovação
		expect(r.estado).toBe(EstadoJornada.EM_ANALISE)
	})

	it('com o resto conferido, a jornada fica com o desfecho de quem valeu', async () => {
		const [rg, cc1, cc2, cr] = leva as [Documento, Documento, Documento, Documento]
		await conferir([rg, cc2, cr])

		const r = await disputar(cc1.id.value)

		expect(r.ganhos).toBe(1)
		expect(r.codigos).toHaveLength(1)
		// quem perde para a aprovação já encontra a jornada fora de EM_ANALISE; para a devolução, o documento devolvido
		if (r.situacao === SituacaoDocumento.APROVADO) {
			expect(r.estado).toBe(EstadoJornada.CONTA_LIBERADA)
			expect(['TRANSICAO_DE_DOCUMENTO_INVALIDA', 'PRE_APROVACAO_NAO_ESTA_EM_ANALISE']).toContain(
				String(r.codigos[0]),
			)
		} else {
			expect(r.situacao).toBe(SituacaoDocumento.DEVOLVIDO)
			expect(r.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
			expect(r.codigos).toEqual(['TRANSICAO_DE_DOCUMENTO_INVALIDA'])
		}
	})

	/**
	 * A renda que decide a leva é lida depois da trava do cliente (#297, "régua da decisão lida antes da trava"): o
	 * corretor troca a renda para INFORMAL segurando o cliente (`DeclararRenda`, `FOR UPDATE`), a decisão do último
	 * documento começa no meio e espera; depois do commit, ela vê a renda nova, que pede o extrato que a leva não tem.
	 * Ler o cliente antes da trava liberaria a conta pela renda FORMAL de antes.
	 */
	describe('com o corretor trocando a renda para INFORMAL ao mesmo tempo', () => {
		it('a aprovação do correspondente vê a renda nova: a jornada não vai a CONTA_LIBERADA', async () => {
			const [rg, cc1, cc2, cr] = leva as [Documento, Documento, Documento, Documento]
			await conferir([rg, cc2, cr])

			const declarando = await rendaPorFora('INFORMAL')
			const aprovar = codigoDe(
				bed.resolve<AprovarDocumento>(AprovarDocumento).execute({ id: cc1.id.value }, correspondente),
			)
			expect(await alguemEsperando(declarando.pid)).toBe(true)
			await declarando.commit()

			expect(await aprovar).toBeNull()
			const documento = await bed.resolve<DocumentoRepository>(DocumentoRepository).findById(cc1.id.value)
			expect(documento?.situacao).toBe(SituacaoDocumento.APROVADO)
			const jornada = await bed.resolve<JornadaRepository>(JornadaRepository).findByClienteId(CLIENTE_ID)
			expect(jornada?.estado).toBe(EstadoJornada.EM_ANALISE)
		})

		it('a conferência do corretor vê a renda nova: o contracheque sai da leva e a jornada fica em análise', async () => {
			const [rg, cc1, cc2, cr] = leva as [Documento, Documento, Documento, Documento]
			await conferir([rg, cc2, cr])

			const declarando = await rendaPorFora('INFORMAL')
			const conferindo = codigoDe(
				bed
					.resolve<ConferirDocumentoDaPreAprovacao>(ConferirDocumentoDaPreAprovacao)
					.execute({ id: cc1.id.value }, corretor),
			)
			expect(await alguemEsperando(declarando.pid)).toBe(true)
			await declarando.commit()

			expect(await conferindo).toBe('DOCUMENTO_FORA_DA_PRE_APROVACAO')
			const jornada = await bed.resolve<JornadaRepository>(JornadaRepository).findByClienteId(CLIENTE_ID)
			expect(jornada?.estado).toBe(EstadoJornada.EM_ANALISE)
		})
	})
})

/**
 * Uma transação de fora que trava o cliente como o `DeclararRenda` (`FOR UPDATE`), troca a renda e só faz o commit
 * quando o teste manda. Devolve o pid dela, para o teste esperar uma sessão parada **nela** (o banco de teste é
 * dividido entre as frentes, cada uma no seu schema).
 */
async function rendaPorFora(rendaTipo: 'INFORMAL') {
	let travou!: (pid: number) => void
	const travada = new Promise<number>(r => {
		travou = r
	})
	let liberar!: () => void
	const portao = new Promise<void>(r => {
		liberar = r
	})
	const transacao = db.transaction(async tx => {
		await tx.execute(sql`select 1 from cliente where id = ${CLIENTE_ID} for update`)
		await tx.update(clienteTable).set({ rendaTipo }).where(eq(clienteTable.id, CLIENTE_ID))
		const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)
		travou(Number(rows[0]?.pid))
		await portao
	})
	const pid = await travada
	return {
		pid,
		commit: async () => {
			liberar()
			await transacao
		},
	}
}

/** Espera até alguma sessão estar parada numa trava da transação `pid` (o "começou no meio"). */
const alguemEsperando = async (pid: number, timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where ${pid}::int = any(pg_blocking_pids(pid))
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(r => setTimeout(r, 25))
	}
	return false
}

const codigoDe = (p: Promise<unknown>) =>
	p.then(
		() => null,
		(erro: { code?: string }) => erro.code ?? String(erro),
	)
