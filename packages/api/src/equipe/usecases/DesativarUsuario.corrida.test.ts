import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { ConfirmarDocumentoDoOnboarding } from '@documento/usecases/ConfirmarDocumentoDoOnboarding'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { CarteiraDoCorretor, ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { DesativarUsuario, EscolherCorrespondente, TransferirCarteira } from '@equipe/usecases'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { EnviarParaAnalise } from '@jornada/usecases'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { PreAnalise } from '@pre-analise/entities'
import { DrizzlePreAnaliseRepository, PreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { db, pool } from '@shared/db/drizzle'
import {
	cliente as clienteTabela,
	documento as documentoTabela,
	eventoAuditoria,
	jornada,
	negociacao,
	notificacao,
	preAnalise,
	usuario,
} from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { MockDocumentoStorage } from '@shared/storage'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { and, eq, sql } from 'drizzle-orm'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretorDoCliente = async (id: string) =>
	(await db.execute<{ corretor_id: string }>(sql`select corretor_id from cliente where id = ${id}`)).rows[0]
		?.corretor_id
const cpfNovo = () => String(Math.floor(Math.random() * 1e11)).padStart(11, '7')

/**
 * Review da #79: a carteira não pode ganhar linha nova de um corretor que está saindo, nem ir para
 * um destino que está saindo. A desativação e a transferência travam a linha do usuário, e o banco
 * recusa carteira em nome de corretor inativo (migration 0038).
 */
describe('carteira e saída do corretor · Postgres', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('um cadastro em andamento termina antes, e o cliente novo vai junto com a carteira', async () => {
		await criarCliente({ corretorId: CORRETOR_ID })
		const conexao = await pool.connect()
		const novo = randomUUID()
		try {
			await conexao.query('begin')
			await conexao.query('insert into cliente (id, cpf, nome, corretor_id) values ($1, $2, $3, $4)', [
				novo,
				cpfNovo(),
				'Chegou agora',
				CORRETOR_ID,
			])

			const desativacao = bed
				.resolve<DesativarUsuario>(DesativarUsuario)
				.execute({ id: CORRETOR_ID, ativo: false, destinoId: OUTRO_CORRETOR }, gerente)
			await new Promise(resolve => setTimeout(resolve, 300))
			await conexao.query('commit')
			await desativacao
		} finally {
			conexao.release()
		}

		expect(await corretorDoCliente(novo)).toBe(OUTRO_CORRETOR)
		expect(await bed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor).tamanho(CORRETOR_ID)).toBe(0)
	})

	it('o banco recusa carteira nova em nome de corretor inativo', async () => {
		await db.execute(sql`update usuario set ativo = false where id = ${CORRETOR_ID}`)

		const { error } = await tryCatchAsync(() => criarCliente({ corretorId: CORRETOR_ID }))

		expect(String((error as Error)?.cause ?? error)).toMatch(/corretor inativo/)
	})

	it('a transferência trava o destino: uma saída do destino em andamento espera, e depois vê a carteira', async () => {
		await criarCliente({ corretorId: CORRETOR_ID })
		const terceiro = randomUUID()
		await db.execute(
			sql`insert into auth.users (id, email) values (${terceiro}, ${`t-${terceiro}@dw.com`}) on conflict do nothing`,
		)
		await db.execute(
			sql`insert into usuario (id, nome, email, papel, ativo) values (${terceiro}, 'Terceiro', ${`t-${terceiro}@dw.com`}, 'CORRETOR', true)`,
		)

		const transferencia = db.transaction(async tx => {
			const feito = await bed
				.resolve<TransferirCarteira>(TransferirCarteira)
				.execute({ id: CORRETOR_ID, destinoId: OUTRO_CORRETOR }, { ...gerente, tx })
			await new Promise(resolve => setTimeout(resolve, 300))
			return feito
		})
		await new Promise(resolve => setTimeout(resolve, 100))
		const saidaDoDestino = tryCatchAsync(() =>
			bed.resolve<DesativarUsuario>(DesativarUsuario).execute({ id: OUTRO_CORRETOR, ativo: false }, gerente),
		)

		await transferencia
		const { error } = await saidaDoDestino
		expect((error as { code?: string })?.code).toBe('CARTEIRA_SEM_DESTINO')
		expect((await bed.resolve<UsuarioRepository>(UsuarioRepository).findById(OUTRO_CORRETOR))?.ativo).toBe(
			true,
		)
	})

	/**
	 * Review da #83: a saída com destino trava as duas linhas na ordem do id, como a transferência.
	 * Aqui uma transação já segura o destino (o de id menor) e depois pede quem sai: se a saída
	 * travasse quem sai primeiro, as duas se esperariam em círculo e o Postgres mataria uma.
	 */
	it('a saída com destino não trava em círculo com uma transferência cruzada', async () => {
		const [menor, maior] = [CORRETOR_ID, OUTRO_CORRETOR].sort() as [string, string]
		await criarCliente({ corretorId: maior })
		const conexao = await pool.connect()
		try {
			await conexao.query('begin')
			await conexao.query("set local lock_timeout = '3s'")
			await conexao.query('select id from usuario where id = $1 for update', [menor])

			const saida = tryCatchAsync(() =>
				bed
					.resolve<DesativarUsuario>(DesativarUsuario)
					.execute({ id: maior, ativo: false, destinoId: menor }, gerente),
			)
			await new Promise(resolve => setTimeout(resolve, 300))
			const cruzada = await tryCatchAsync(() =>
				conexao.query('select id from usuario where id = $1 for update', [maior]),
			)
			await conexao.query(cruzada.error ? 'rollback' : 'commit')

			expect(cruzada.error).toBeNull()
			expect((await saida).error).toBeNull()
		} finally {
			conexao.release()
		}

		expect(await bed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor).tamanho(maior)).toBe(0)
		expect((await bed.resolve<UsuarioRepository>(UsuarioRepository).findById(maior))?.ativo).toBe(false)
	})
})

/** Espera o banco relatar uma sessão bloqueada por outra (molde `TriarLead.corrida.test.ts`). */
const alguemEsperandoTrava = async (
	timeoutMs = 5000,
	terminou: () => boolean = () => false,
): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite && !terminou()) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

/**
 * Task 106.5, E-9 (C-E14): `usuario` sempre antes de `pre_analise`. O envio do cliente escolhe o correspondente
 * (`usuario` `for share`) antes de travar a pré-análise; a saída trava o `usuario` e depois as pré-análises dele. Nas
 * duas ordens de chegada, nenhuma das duas cai em 500 nem em deadlock, e a pré-análise não fica com uma conta inativa.
 */
describe('saída do correspondente × envio do cliente para a análise · Postgres', () => {
	let bed: TestBed
	const cliente = { clienteId: CLIENTE_ID }
	const donoDaPreAnalise = async () => {
		const [linha] = await db.select().from(preAnalise).where(eq(preAnalise.clienteId, CLIENTE_ID))
		return linha
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				DOCUMENTO_REGISTRY,
				JORNADA_REGISTRY,
				INSTANCE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
			],
			tables: TABELAS,
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		await db
			.insert(clienteTabela)
			.values({ id: CLIENTE_ID, cpf: '52998224725', origem: 'APP', rendaTipo: 'FORMAL' })
		await db.insert(jornada).values({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			estado: EstadoJornada.DOCUMENTOS_PENDENTES,
			documentosEnviados: 2,
		})
		for (const tipo of ['CONTRACHEQUE', 'CONTRACHEQUE', 'COMPROVANTE_RESIDENCIA'] as const)
			await criarDocumento({ clienteId: CLIENTE_ID, tipo, situacao: 'AGUARDANDO_REVISAO' })
	})
	afterAll(() => bed.destroy())

	it('o envio que começa no meio da saída espera, segue com 200 e a pré-análise nasce órfã', async () => {
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)
		const preAnalises = bed.resolve<PreAnaliseRepository>(PreAnaliseRepository)

		let envio: Promise<{ error: unknown }> = Promise.resolve({ error: null })
		const saida = tryCatchAsync(() =>
			db.transaction(async tx => {
				// a ordem da `DesativarUsuario`: trava quem sai, e só depois mexe nas pré-análises dele
				await usuarios.findByIdTravado(CORRESPONDENTE_ID, tx)
				envio = tryCatchAsync(() => bed.resolve<EnviarParaAnalise>(EnviarParaAnalise).execute({}, cliente))
				expect(await alguemEsperandoTrava()).toBe(true)
				await preAnalises.orfanarAbertasDe(CORRESPONDENTE_ID, tx)
				await tx.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			}),
		)

		expect((await saida).error).toBeNull()
		expect((await envio).error).toBeNull()
		const linha = await donoDaPreAnalise()
		expect(linha?.encerradaEm).toBeNull()
		expect(linha?.correspondenteId).toBeNull()
	})

	it('a saída que começa no meio do envio espera, e deixa órfã a pré-análise que ele acabou de dar', async () => {
		const envio = db.transaction(async tx => {
			const feito = await bed.resolve<EnviarParaAnalise>(EnviarParaAnalise).execute({}, { ...cliente, tx })
			await new Promise(resolve => setTimeout(resolve, 300))
			return feito
		})
		await new Promise(resolve => setTimeout(resolve, 100))
		const saida = tryCatchAsync(() =>
			bed
				.resolve<DesativarUsuario>(DesativarUsuario)
				.execute({ id: CORRESPONDENTE_ID, ativo: false }, gerente),
		)

		await envio
		expect((await saida).error).toBeNull()
		const linha = await donoDaPreAnalise()
		expect(linha?.encerradaEm).toBeNull()
		expect(linha?.correspondenteId).toBeNull()
	})

	/**
	 * Review pontual do 106.5 (P2, deadlock 40P01): a confirmação do documento trava a `pre_analise` e depois o
	 * `auditar` grava `notificacao` para o correspondente X, cuja FK pede `KEY SHARE` na linha de `usuario` X. A saída
	 * segura `usuario` X e depois escreve na `pre_analise`. Com `findByIdTravado` em `FOR UPDATE`, que bloqueia o
	 * `KEY SHARE`, as duas se esperavam em círculo. Com `FOR NO KEY UPDATE` a confirmação não espera a saída.
	 */
	it('a confirmação do documento não espera a linha do correspondente que sai: sem deadlock, e a pré-análise fica órfã', async () => {
		await new DrizzlePreAnaliseRepository().save(
			PreAnalise.abrir({ clienteId: CLIENTE_ID, correspondenteId: CORRESPONDENTE_ID, agora: new Date() }),
		)
		const documento = await criarDocumento({
			clienteId: CLIENTE_ID,
			tipo: 'RG_CPF',
			situacao: 'ENVIANDO',
			origem: 'APP',
		})
		const storage = new MockDocumentoStorage()
		storage.enviados.set(`documento/${documento.id}`, {
			bytes: new Uint8Array(1000),
			contentType: 'application/pdf',
		})
		const confirmar = new ConfirmarDocumentoDoOnboarding(
			bed.resolve<DocumentoRepository>(DocumentoRepository),
			bed.resolve<JornadaRepository>(JornadaRepository),
			storage,
			bed.resolve<ClienteRepository>(ClienteRepository),
			bed.resolve<PreAnaliseRepository>(PreAnaliseRepository),
			bed.resolve<NegociacaoRepository>(NegociacaoRepository),
			bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository),
			bed.resolve<UsuarioRepository>(UsuarioRepository),
			bed.resolve<ProcessosDoCorrespondente>(ProcessosDoCorrespondente),
		)
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)
		const preAnalises = bed.resolve<PreAnaliseRepository>(PreAnaliseRepository)

		let confirmacao: Promise<{ error: unknown }> = Promise.resolve({ error: null })
		const saida = tryCatchAsync(() =>
			db.transaction(async tx => {
				// a ordem da `DesativarUsuario`: trava quem sai, e só depois mexe nas pré-análises dele
				await usuarios.findByIdTravado(CORRESPONDENTE_ID, tx)
				let confirmou = false
				confirmacao = tryCatchAsync(() => confirmar.execute({ id: documento.id }, cliente)).finally(() => {
					confirmou = true
				})
				// O banco é remoto: a confirmação leva segundos até chegar à linha do correspondente. Espera até ela
				// terminar (verde) ou alguém aparecer bloqueado (vermelho). Falha aqui, antes de esperá-la: esperá-la
				// bloqueada por esta transação pendurava o teste.
				expect(await alguemEsperandoTrava(30000, () => confirmou)).toBe(false)
				await confirmacao
				await preAnalises.orfanarAbertasDe(CORRESPONDENTE_ID, tx)
				await tx.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			}),
		)

		expect((await saida).error).toBeNull()
		expect((await confirmacao).error).toBeNull()
		const avisos = await db
			.select()
			.from(notificacao)
			.where(
				and(
					eq(notificacao.destinatarioId, CORRESPONDENTE_ID),
					eq(notificacao.tipo, 'DOCUMENTO_PARA_REVISAR'),
				),
			)
		expect(avisos.length).toBeGreaterThan(0)
		const linha = await donoDaPreAnalise()
		expect(linha?.correspondenteId).toBeNull()
		expect(linha?.encerradaEm).toBeNull()
		const [doc] = await db.select().from(documentoTabela).where(eq(documentoTabela.id, documento.id))
		expect(doc?.situacao).toBe('AGUARDANDO_REVISAO')
	})

	/**
	 * Review pontual do 106.5 (mesma classe: "sobe de modo na mesma linha"): a saída de um Gerente Y trava `usuario` Y e
	 * depois a contagem (`travarGerentesAtivos`), que trava os Gerentes ativos por id, G1 e Y. Um aviso aos Gerentes
	 * grava `notificacao` para os dois num INSERT só, e a FK pede `KEY SHARE` em cada linha. Com `FOR UPDATE` na
	 * contagem, a saída esperava o `KEY SHARE` de outra transação em Y já com G1 travada, e essa pedia `KEY SHARE` em G1:
	 * 40P01. Com `FOR NO KEY UPDATE` a contagem segue serializada (um NKU contra outro) e o aviso não espera.
	 */
	it('a contagem dos Gerentes da saída de um Gerente não espera o aviso que grava nas linhas deles: sem deadlock', async () => {
		const G1 = ADMIN_ID
		const Y = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
		await db
			.insert(usuario)
			.values({ id: Y, nome: 'Gerente Y', email: 'y@dwimoveisjp.com.br', papel: Papel.GERENTE })
		const evento = randomUUID()
		await db.insert(eventoAuditoria).values({
			id: evento,
			acao: 'abrir_solicitacao',
			autorTipo: 'SISTEMA',
			entidade: 'solicitacao',
			entidadeId: randomUUID(),
			dados: {},
		})
		const aviso = (destinatarioId: string) => ({
			id: randomUUID(),
			destinatarioId,
			tipo: 'SOLICITACAO_ADMINISTRATIVA' as const,
			titulo: 'Solicitação ao Gerente',
			descricao: 'Aviso aos Gerentes',
			entidade: 'solicitacao',
			entidadeId: randomUUID(),
			eventoAuditoriaId: evento,
			email: 'PENDENTE' as const,
		})
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)

		let travou = false
		let soltar: () => void = () => undefined
		const portao = new Promise<void>(resolve => {
			soltar = resolve
		})
		// T1: a saída de Y. Fica com as travas até o aviso terminar, para o ciclo se fechar de verdade.
		const saida = tryCatchAsync(() =>
			db.transaction(async tx => {
				await usuarios.findByIdTravado(Y, tx)
				await usuarios.travarGerentesAtivos(tx)
				travou = true
				await portao
			}),
		)
		// T2: o aviso, que toma `KEY SHARE` em Y primeiro e em G1 depois (ordem contrária à da contagem).
		const avisando = tryCatchAsync(() =>
			db.transaction(async tx => {
				try {
					await tx.insert(notificacao).values(aviso(Y))
					// vermelho: a contagem bloqueia em Y (já com G1 travada) e `travou` nunca vira verdadeiro
					expect(await alguemEsperandoTrava(30000, () => travou)).toBe(false)
					await tx.insert(notificacao).values(aviso(G1))
				} finally {
					soltar()
				}
			}),
		)

		expect((await avisando).error).toBeNull()
		expect((await saida).error).toBeNull()
		const avisos = await db.select().from(notificacao).where(eq(notificacao.eventoAuditoriaId, evento))
		expect(avisos.map(a => a.destinatarioId).sort()).toEqual([G1, Y].sort())
	})
})

/**
 * Review das telas do Gerente (item 43): a saída do correspondente passa os processos abertos a outro,
 * mas só vê os que já estão gravados. A escolha do correspondente da sinalização lia a fila sem
 * trava: uma saída que terminasse entre a escolha e a gravação deixava o processo novo com a conta
 * inativa, fora de toda fila — o que o item 43 prometia acabar. Agora a escolha trava o escolhido
 * para leitura, como a `CorretorDoLink`: a saída espera, e depois leva o processo novo junto.
 */
describe('saída do correspondente × escolha em andamento · Postgres', () => {
	let bed: TestBed
	const OUTRO_CORRESPONDENTE = randomUUID()
	const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		// Ativo, mas fora do rodízio: a escolha só tem o CORRESPONDENTE_ID, e a saída pode mandar para este.
		// `usuario.id` referencia `auth.users` (FK), então a conta nasce lá primeiro, como o terceiro acima.
		await db.execute(
			sql`insert into auth.users (id, email) values (${OUTRO_CORRESPONDENTE}, ${`c-${OUTRO_CORRESPONDENTE}@dw.com`}) on conflict do nothing`,
		)
		await db.execute(
			sql`insert into usuario (id, nome, email, papel, ativo, disponivel) values (${OUTRO_CORRESPONDENTE}, 'Outro correspondente', ${`c-${OUTRO_CORRESPONDENTE}@dw.com`}, 'CORRESPONDENTE', true, false)`,
		)
	})
	afterAll(() => bed.destroy())

	it('a saída espera a escolha em andamento e leva o processo que ela atribuiu', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID })
		const empreendimento = await criarEmpreendimento()
		const unidade = await criarUnidade(empreendimento.id)
		const n = await criarNegociacao({ clienteId: cliente.id, unidadeId: unidade.id, corretorId: CORRETOR_ID })

		const atribuicao = db.transaction(async tx => {
			const { correspondenteId } = await bed
				.resolve<EscolherCorrespondente>(EscolherCorrespondente)
				.execute({}, { ...corretor, tx })
			await new Promise(resolve => setTimeout(resolve, 300))
			await tx.update(negociacao).set({ correspondenteId }).where(eq(negociacao.id, n.id))
			return correspondenteId
		})
		await new Promise(resolve => setTimeout(resolve, 100))
		const saida = bed
			.resolve<DesativarUsuario>(DesativarUsuario)
			.execute({ id: CORRESPONDENTE_ID, ativo: false, destinoId: OUTRO_CORRESPONDENTE }, gerente)

		expect(await atribuicao).toBe(CORRESPONDENTE_ID)
		await saida
		const [linha] = await db
			.select({ correspondenteId: negociacao.correspondenteId })
			.from(negociacao)
			.where(eq(negociacao.id, n.id))
		expect(linha?.correspondenteId).toBe(OUTRO_CORRESPONDENTE)
	})
})
