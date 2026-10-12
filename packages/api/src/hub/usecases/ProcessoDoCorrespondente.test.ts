import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db, pool } from '@shared/db/drizzle'
import {
	cliente,
	documentoPersonalizado,
	negociacao as negociacaoTabela,
	usuario,
} from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarAnotacao,
	criarCorrespondente,
	criarDocumento,
	criarEmpreendimento,
	criarEvento,
	criarFinanceiro,
	criarNegociacao,
	criarProcessoCompleto,
	criarRetorno,
	criarSimulacao,
	criarUnidade,
	diasAtras,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { ProcessoDoCorrespondente } from './ProcessoDoCorrespondente'

const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
/** Banco remoto: semear uma dúzia de linhas passa dos 5 s padrão. */
const LENTO = 60_000
const AGORA = new Date('2026-09-22T15:00:00-03:00')

describe('hub · C02 processo do correspondente', () => {
	let bed: TestBed
	const ler = (id: string) =>
		bed.resolve<ProcessoDoCorrespondente>(ProcessoDoCorrespondente).execute({ id }, correspondente)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	const processo = (
		etapa: string,
		extra: Record<string, unknown> = {},
		correspondenteId = CORRESPONDENTE_ID,
	) =>
		criarProcessoCompleto({
			cliente: 'Ana Paula Santos',
			correspondenteId,
			corretorId: CORRETOR_ID,
			processo: { etapa: etapa as never, ...extra },
		})

	it(
		'cabeçalho, contagens, etapas pela trilha e o complemento de cada uma',
		async () => {
			const { c, p } = await processo('EM_ANALISE', {
				protocolo: '2026-0841',
				enviadoEm: diasAtras(11, AGORA),
				banco: 'BANCO_DO_BRASIL',
				criadoEm: diasAtras(15, AGORA),
				atualizadoEm: diasAtras(10, AGORA),
			})
			const evento = (etapa: string, dias: number) =>
				criarEvento({
					acao: 'avancar_etapa_bancaria',
					entidade: 'processo_caixa',
					entidadeId: p.id,
					dados: { etapa },
					em: diasAtras(dias, AGORA),
				})
			await evento('SIMULACAO', 13)
			await evento('DOCUMENTACAO_ENVIADA', 11)
			await evento('EM_ANALISE', 10)
			await criarSimulacao({
				processoId: p.id,
				registradaPor: CORRESPONDENTE_ID,
				parcelaEstimada: '1500.00',
				registradaEm: diasAtras(14, AGORA),
			})
			await criarSimulacao({
				processoId: p.id,
				registradaPor: CORRESPONDENTE_ID,
				parcelaEstimada: '1847.00',
				registradaEm: diasAtras(13, AGORA),
			})
			await criarRetorno({
				processoId: p.id,
				registradoPor: CORRESPONDENTE_ID,
				tipo: 'INCONFORMIDADE',
				descricao: 'holerite ilegível',
				recebidoEm: diasAtras(6, AGORA),
				resolvidoEm: diasAtras(5, AGORA),
				resolvidoPor: CORRESPONDENTE_ID,
			})
			await criarRetorno({
				processoId: p.id,
				registradoPor: CORRESPONDENTE_ID,
				tipo: 'INCONFORMIDADE',
				descricao: 'certidão vencida',
				recebidoEm: diasAtras(3, AGORA),
			})
			const devolvido = await criarDocumento({
				clienteId: c.id,
				tipo: 'CERTIDAO_ESTADO_CIVIL',
				situacao: 'DEVOLVIDO',
				enviadoEm: diasAtras(9, AGORA),
			})
			const reenviado = await criarDocumento({
				clienteId: c.id,
				tipo: 'CERTIDAO_ESTADO_CIVIL',
				situacao: 'AGUARDANDO_REVISAO',
				tentativa: 2,
				enviadoEm: diasAtras(2, AGORA),
				anexadoPor: OUTRO_CORRETOR,
			})
			const rg = await criarDocumento({
				clienteId: c.id,
				tipo: 'RG_CPF',
				situacao: 'APROVADO',
				enviadoEm: diasAtras(12, AGORA),
			})
			await criarDocumento({
				clienteId: c.id,
				tipo: 'FGTS',
				situacao: 'ENVIANDO',
				enviadoEm: diasAtras(1, AGORA),
			})

			const tela = await ler(p.id)

			expect(tela.processo).toEqual({
				id: p.id,
				cliente: 'Ana Paula Santos',
				protocolo: '2026-0841',
				etapa: 'EM_ANALISE',
				naEtapaDesdeEm: diasAtras(10, AGORA),
				unidade: expect.stringMatching(/^Reserva do Vale · T2 · /),
				corretor: 'Corretor de Teste',
				clienteWhatsapp: null,
				corretorWhatsapp: null,
			})
			expect(tela.contagem).toEqual({ documentos: 2, simulacoes: 2, retornos: 2 })
			// Processo de antes da task 65: passou dos documentos à simulação sem análise de crédito, e a
			// etapa fica como não alcançada, sem data.
			expect(tela.etapas.map(e => [e.etapa, e.estado, e.em])).toEqual([
				['DOCUMENTOS_RECEBIDOS', 'feito', diasAtras(15, AGORA)],
				['ANALISE_CREDITO', 'futuro', null],
				['SIMULACAO', 'feito', diasAtras(13, AGORA)],
				['AGUARDANDO_ASSINATURA', 'feito', null],
				['DOCUMENTACAO_ENVIADA', 'feito', diasAtras(11, AGORA)],
				['EM_ANALISE', 'atual', diasAtras(10, AGORA)],
				['CONFORME', 'futuro', null],
			])
			expect(tela.complemento).toEqual({
				// os dois da aba: o devolvido já reenviado e o que ainda sobe não contam (task 54)
				documentos: { quantidade: 2, ultimoAnexadoPor: 'Outro Corretor' },
				simulacao: { parcelaEstimada: '1847.00' },
				envio: {
					protocolo: '2026-0841',
					enviadoEm: diasAtras(11, AGORA),
					banco: 'BANCO_DO_BRASIL',
					bancoNome: 'Banco do Brasil',
				},
				analise: { desdeEm: diasAtras(10, AGORA), ultimoRetornoEm: diasAtras(3, AGORA) },
				credito: null,
				// processo de antes da task 03: nenhum marco gravado
				assinatura: {
					aceiteEm: null,
					formularioEm: null,
					formularioPor: null,
					entrevistaEm: null,
					assinadoEm: null,
					assinadoComArquivo: false,
					pedeEntrevista: false,
				},
			})
			expect(tela.simulacoes.map(s => [s.parcelaEstimada, s.vigente])).toEqual([
				['1847.00', true],
				['1500.00', false],
			])
			expect(tela.simulacoes[0]).toMatchObject({
				valorUnidade: '342000.00',
				prazoMeses: 360,
				registradaPor: 'Correspondente de Teste',
				registradaEm: diasAtras(13, AGORA),
			})
			expect(tela.retornos.map(r => [r.descricao, r.resolvidoEm])).toEqual([
				['certidão vencida', null],
				['holerite ilegível', diasAtras(5, AGORA)],
			])
			// O mais recente de cada tipo, na ordem do enum; o que ainda está subindo não entra.
			expect(tela.documentos).toEqual([
				{ id: rg.id, tipo: 'RG_CPF', situacao: 'APROVADO', enviadoEm: diasAtras(12, AGORA), nome: null },
				{
					id: reenviado.id,
					tipo: 'CERTIDAO_ESTADO_CIVIL',
					situacao: 'AGUARDANDO_REVISAO',
					enviadoEm: diasAtras(2, AGORA),
					nome: null,
				},
			])
			expect(tela.documentos.map(d => d.id)).not.toContain(devolvido.id)
			// Do contato, só o WhatsApp (task 92, reunião de 08/10): nem e-mail nem outro telefone.
			expect(JSON.stringify(tela)).not.toMatch(/telefone|email/i)
		},
		LENTO,
	)

	it(
		'as ações são as que a etapa admite',
		async () => {
			const acoes = async (etapa: string, extra: Record<string, unknown> = {}) =>
				(await ler((await processo(etapa, extra)).p.id)).acoes

			// Nos documentos recebidos, a análise de crédito; aprovada, a simulação (task 65).
			expect(await acoes('DOCUMENTOS_RECEBIDOS')).toEqual([
				'REGISTRAR_ANALISE_DE_CREDITO',
				'ANEXOS_DA_ANALISE',
			])
			expect(await acoes('ANALISE_CREDITO')).toEqual(['CADASTRAR_SIMULACAO'])
			expect(await acoes('CREDITO_NAO_APROVADO', { encerradoEm: diasAtras(1, AGORA) })).toEqual([])
			// Em simulação quem age é o corretor (o aceite do cliente).
			expect(await acoes('SIMULACAO')).toEqual(['CADASTRAR_SIMULACAO'])
			// Task 03, decisão 1 de 29/09: o banco mudou as condições depois do aceite. Desde a task 87 (08/10)
			// a volta é o "Refazer simulação", e o "Cadastrar nova simulação" não aparece mais.
			expect(await acoes('AGUARDANDO_ASSINATURA')).toEqual([
				'LIBERAR_FORMULARIO',
				'REGISTRAR_ENVIO',
				'REFAZER_SIMULACAO',
			])
			expect(await acoes('DOCUMENTACAO_ENVIADA', { protocolo: 'P-1' })).toEqual(['AVANCAR_ETAPA'])
			expect(await acoes('EM_ANALISE', { protocolo: 'P-2' })).toEqual([
				'REGISTRAR_CONFORMIDADE',
				'REGISTRAR_INCONFORMIDADE',
			])
			expect(await acoes('INCONFORME', { protocolo: 'P-3' })).toEqual([
				'REGISTRAR_CONFORMIDADE',
				'REGISTRAR_INCONFORMIDADE',
				'REENVIAR',
			])
			// Com correção do corretor em aberto, reenviar e a conformidade somem (anexo B, item 35):
			// o correspondente espera o corretor, e só outra inconformidade continua cabendo.
			const { p: comCorrecao } = await processo('INCONFORME', { protocolo: 'P-4' })
			await criarRetorno({ processoId: comCorrecao.id, registradoPor: CORRESPONDENTE_ID })
			expect((await ler(comCorrecao.id)).acoes).toEqual(['REGISTRAR_INCONFORMIDADE'])
		},
		LENTO,
	)

	/**
	 * Review da #245: o site só oferece o campo Banco quando a leitura traz a chave `banco`, o sinal de que
	 * a API no ar grava o banco. Antes do envio ela vai nula, mas vai: sem a chave, o site trataria esta
	 * API como a de antes e mandaria o envio sem banco, que o zod recusa.
	 */
	it(
		'antes do envio, a C02 manda as chaves do banco, nulas',
		async () => {
			const { p } = await processo('AGUARDANDO_ASSINATURA')
			const envio = JSON.parse(JSON.stringify((await ler(p.id)).complemento.envio))
			expect(envio).toEqual({ protocolo: null, enviadoEm: null, banco: null, bancoNome: null })
			expect('banco' in envio).toBe(true)
		},
		LENTO,
	)

	/**
	 * Task 88 (reunião de 08/10): o corretor registrou o assinado subindo o PDF. A C02 diz que há arquivo
	 * e oferece baixá-lo, antes e depois do envio; sem o arquivo (o correspondente só registrou), não.
	 */
	it(
		'com o PDF assinado do corretor, a C02 oferece baixar o arquivo, antes e depois do envio',
		async () => {
			const id = crypto.randomUUID()
			const marcos = (comArquivo: boolean) => ({
				id: comArquivo ? id : crypto.randomUUID(),
				aceiteEm: diasAtras(3, AGORA),
				aceitePor: CORRETOR_ID,
				formularioEm: diasAtras(2, AGORA),
				formularioPor: CORRESPONDENTE_ID,
				assinadoEm: diasAtras(1, AGORA),
				assinadoPor: comArquivo ? CORRETOR_ID : CORRESPONDENTE_ID,
			})
			const { p } = await processo('AGUARDANDO_ASSINATURA', {
				...marcos(true),
				formularioChave: `formulario/${id}/${crypto.randomUUID()}.pdf`,
				assinadoChave: `formulario/${id}/${crypto.randomUUID()}.pdf`,
			})
			const tela = await ler(p.id)
			expect(tela.complemento.assinatura.assinadoComArquivo).toBe(true)
			expect(tela.acoes).toEqual(['REGISTRAR_ENVIO', 'REFAZER_SIMULACAO', 'BAIXAR_ASSINADO'])

			await db.execute(
				sql`update processo_caixa set etapa = 'DOCUMENTACAO_ENVIADA', protocolo = 'P-88' where id = ${p.id}`,
			)
			expect((await ler(p.id)).acoes).toEqual(['AVANCAR_ETAPA', 'BAIXAR_ASSINADO'])

			const semArquivo = marcos(false)
			const { p: soRegistro } = await processo('AGUARDANDO_ASSINATURA', {
				...semArquivo,
				formularioChave: `formulario/${semArquivo.id}/${crypto.randomUUID()}.pdf`,
			})
			const outra = await ler(soRegistro.id)
			expect(outra.complemento.assinatura.assinadoComArquivo).toBe(false)
			expect(outra.acoes).not.toContain('BAIXAR_ASSINADO')
		},
		LENTO,
	)

	/**
	 * Anexo B, P2 do A5: "na etapa desde" era o `atualizado_em`, que o "Corrigido" do corretor, outra
	 * inconformidade ou uma simulação nova tocam sem mudar a etapa, e a contagem voltava a zero.
	 */
	it(
		'na etapa desde é a entrada mais recente na etapa atual, não o último toque no processo',
		async () => {
			const { p } = await processo('INCONFORME', {
				protocolo: 'P-10',
				criadoEm: diasAtras(15, AGORA),
				atualizadoEm: diasAtras(1, AGORA),
			})
			const trilha: [string, string, number][] = [
				['avancar_etapa_bancaria', 'EM_ANALISE', 10],
				['registrar_retorno', 'INCONFORME', 8],
				['avancar_etapa_bancaria', 'EM_ANALISE', 6],
				['registrar_retorno', 'INCONFORME', 4],
				['registrar_retorno', 'INCONFORME', 3],
				['resolver_pendencia', 'INCONFORME', 1],
			]
			for (const [acao, etapa, dias] of trilha)
				await criarEvento({
					acao,
					entidade: 'processo_caixa',
					entidadeId: p.id,
					dados: { etapa },
					em: diasAtras(dias, AGORA),
				})
			// Evento da trilha sem etapa (um sinal de parado) não quebra a sequência.
			await criarEvento({
				acao: 'sinalizar_processo_parado',
				entidade: 'processo_caixa',
				entidadeId: p.id,
				dados: { desde: diasAtras(4, AGORA).toISOString(), dias: 2 },
				em: diasAtras(2, AGORA),
			})
			expect((await ler(p.id)).processo.naEtapaDesdeEm).toEqual(diasAtras(4, AGORA))

			// Sem trilha (processo de antes da auditoria), fica o último toque, como antes.
			const { p: semTrilha } = await processo('EM_ANALISE', {
				protocolo: 'P-11',
				atualizadoEm: diasAtras(2, AGORA),
			})
			expect((await ler(semTrilha.id)).processo.naEtapaDesdeEm).toEqual(diasAtras(2, AGORA))
		},
		LENTO,
	)

	/**
	 * Review da #131 (P2): `evento_auditoria` não tem índice por entidade, então cada leitura dela
	 * na C02 varre a tabela. O "na etapa desde" sai da mesma leitura que monta as etapas.
	 */
	it(
		'a C02 lê a trilha de auditoria uma vez só',
		async () => {
			const { p } = await processo('EM_ANALISE', { protocolo: 'P-12' })
			await criarEvento({
				acao: 'avancar_etapa_bancaria',
				entidade: 'processo_caixa',
				entidadeId: p.id,
				dados: { etapa: 'EM_ANALISE' },
				em: diasAtras(3, AGORA),
			})
			const consultas: string[] = []
			const query = pool.query.bind(pool) as (...args: unknown[]) => unknown
			const espiao = spyOn(pool, 'query').mockImplementation(((...args: unknown[]) => {
				const [texto] = args
				consultas.push(typeof texto === 'string' ? texto : String((texto as { text?: unknown })?.text))
				return query(...args)
			}) as never)
			let lido: Awaited<ReturnType<typeof ler>>
			try {
				lido = await ler(p.id)
			} finally {
				espiao.mockRestore()
			}
			expect(lido.processo.naEtapaDesdeEm).toEqual(diasAtras(3, AGORA))
			expect(consultas.filter(q => q.includes('evento_auditoria'))).toHaveLength(1)
		},
		LENTO,
	)

	it(
		'processo cancelado para a linha na etapa mais recente da trilha',
		async () => {
			const linha = async (protocolo: string, trilha: string[]) => {
				const { p } = await processo('CANCELADO', {
					protocolo,
					criadoEm: diasAtras(10, AGORA),
					encerradoEm: diasAtras(1, AGORA),
				})
				for (const [i, etapa] of trilha.entries())
					await criarEvento({
						acao: 'avancar_etapa_bancaria',
						entidade: 'processo_caixa',
						entidadeId: p.id,
						dados: { etapa },
						em: diasAtras(9 - i, AGORA),
					})
				return (await ler(p.id)).etapas.map(e => [e.etapa, e.estado])
			}

			// Desistiu cedo: a trilha só tem a abertura, e a linha para em Documentos.
			expect(await linha('P-7', [])).toEqual([
				['DOCUMENTOS_RECEBIDOS', 'atual'],
				['ANALISE_CREDITO', 'futuro'],
				['SIMULACAO', 'futuro'],
				['AGUARDANDO_ASSINATURA', 'futuro'],
				['DOCUMENTACAO_ENVIADA', 'futuro'],
				['EM_ANALISE', 'futuro'],
				['CONFORME', 'futuro'],
			])
			// Desistiu tarde: a trilha chegou à análise, e é lá que a linha para.
			expect(await linha('P-8', ['SIMULACAO', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE'])).toEqual([
				['DOCUMENTOS_RECEBIDOS', 'feito'],
				['ANALISE_CREDITO', 'futuro'],
				['SIMULACAO', 'feito'],
				['AGUARDANDO_ASSINATURA', 'feito'],
				['DOCUMENTACAO_ENVIADA', 'feito'],
				['EM_ANALISE', 'atual'],
				['CONFORME', 'futuro'],
			])
			// Voltou da pendência para a análise e desistiu lá: vale a etapa mais recente da trilha,
			// não a mais adiante — a pendência já tinha sido resolvida.
			expect(
				await linha('P-10', ['SIMULACAO', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME', 'EM_ANALISE']),
			).toEqual([
				['DOCUMENTOS_RECEBIDOS', 'feito'],
				['ANALISE_CREDITO', 'futuro'],
				['SIMULACAO', 'feito'],
				['AGUARDANDO_ASSINATURA', 'feito'],
				['DOCUMENTACAO_ENVIADA', 'feito'],
				['EM_ANALISE', 'atual'],
				['CONFORME', 'futuro'],
			])
		},
		LENTO,
	)

	/** Task 65: a análise de crédito é etapa da linha, com a data e o resultado no complemento. */
	it(
		'a análise de crédito na linha: aprovada é feita com a data; não aprovada para a linha nela',
		async () => {
			const { p: aprovado } = await processo('SIMULACAO', {
				criadoEm: diasAtras(10, AGORA),
				creditoResultado: 'APROVADO_30',
				creditoEm: diasAtras(8, AGORA),
				creditoPor: ADMIN_ID,
			})
			const lido = await ler(aprovado.id)
			expect(lido.etapas.slice(0, 3).map(e => [e.etapa, e.estado, e.em])).toEqual([
				['DOCUMENTOS_RECEBIDOS', 'feito', diasAtras(10, AGORA)],
				['ANALISE_CREDITO', 'feito', diasAtras(8, AGORA)],
				['SIMULACAO', 'atual', null],
			])
			expect(lido.complemento.credito).toEqual({
				resultado: 'APROVADO_30',
				condicao: null,
				em: diasAtras(8, AGORA),
				por: 'Admin Geral de Teste',
				descricao: null,
				temPrint: false,
			})

			// Task 96: a descrição e o print da análise; o arquivo não vem, só se há um.
			await db.execute(
				sql`update processo_caixa set credito_descricao = 'Print do sistema do banco', credito_print_chave = ${`analise/${aprovado.id}/${randomUUID()}.png`}, credito_print_tipo = 'image/png' where id = ${aprovado.id}`,
			)
			const comAnexos = await ler(aprovado.id)
			expect(comAnexos.complemento.credito).toMatchObject({
				descricao: 'Print do sistema do banco',
				temPrint: true,
			})
			expect(JSON.stringify(comAnexos)).not.toContain('analise/')

			const { p: condicionado } = await processo('CREDITO_NAO_APROVADO', {
				criadoEm: diasAtras(5, AGORA),
				encerradoEm: diasAtras(2, AGORA),
				creditoResultado: 'CONDICIONADO',
				creditoCondicao: 'Entrada mínima de R$ 20 mil',
				creditoEm: diasAtras(2, AGORA),
				creditoPor: CORRESPONDENTE_ID,
			})
			const encerrado = await ler(condicionado.id)
			expect(encerrado.etapas.map(e => [e.etapa, e.estado, e.em])).toEqual([
				['DOCUMENTOS_RECEBIDOS', 'feito', diasAtras(5, AGORA)],
				['ANALISE_CREDITO', 'atual', diasAtras(2, AGORA)],
				['SIMULACAO', 'futuro', null],
				['AGUARDANDO_ASSINATURA', 'futuro', null],
				['DOCUMENTACAO_ENVIADA', 'futuro', null],
				['EM_ANALISE', 'futuro', null],
				['CONFORME', 'futuro', null],
			])
			expect(encerrado.complemento.credito).toMatchObject({
				resultado: 'CONDICIONADO',
				condicao: 'Entrada mínima de R$ 20 mil',
				por: 'Correspondente de Teste',
			})
			expect(encerrado.acoes).toEqual([])
		},
		LENTO,
	)

	it(
		'processo de outro correspondente, sem dono ou inexistente é 404, não 403',
		async () => {
			const outro = await criarCorrespondente()
			const { p: deOutro } = await processo('EM_ANALISE', { protocolo: 'P-9' }, outro.id)
			const semDono = await criarProcessoCompleto({ correspondenteId: null, corretorId: CORRETOR_ID })

			// `await expect(...).rejects` dentro do laço estourou o timeout no bun 1.3.4 (a leitura em si
			// responde em ms); o código de cada tentativa vai para a lista e a asserção é uma só.
			const codigos: string[] = []
			for (const id of [deOutro.id, semDono.p.id, randomUUID()])
				codigos.push(
					await ler(id).then(
						() => 'ENCONTRADO',
						(e: { code: string }) => e.code,
					),
				)
			expect(codigos).toEqual([
				'PROCESSO_NAO_ENCONTRADO',
				'PROCESSO_NAO_ENCONTRADO',
				'PROCESSO_NAO_ENCONTRADO',
			])
		},
		LENTO,
	)

	it(
		'a lista de documentos do processo não traz os de outra negociação do mesmo cliente',
		async () => {
			const { c, n, p } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			const antiga = await criarNegociacao({
				clienteId: c.id,
				unidadeId: (await criarUnidade((await criarEmpreendimento()).id)).id,
				corretorId: CORRETOR_ID,
				etapa: 'CANCELADA',
				encerradaEm: diasAtras(30, AGORA),
				motivoEncerramento: 'cliente desistiu',
			})
			await criarDocumento({ clienteId: c.id, negociacaoId: antiga.id, tipo: 'FGTS', situacao: 'APROVADO' })
			await criarDocumento({ clienteId: c.id, negociacaoId: n.id, tipo: 'RG_CPF', situacao: 'APROVADO' })
			await criarDocumento({ clienteId: c.id, tipo: 'CONTRACHEQUE', situacao: 'AGUARDANDO_REVISAO' })

			const { documentos } = await ler(p.id)

			expect(documentos.map(d => d.tipo).sort()).toEqual(['CONTRACHEQUE', 'RG_CPF'])
		},
		LENTO,
	)
	/**
	 * Achado do percurso de 29/09: renda formal pede dois contracheques na mesma leva, e o
	 * "mais recente de cada tipo" escondia um deles — a aba dizia 3 com a etapa dizendo 4 arquivos,
	 * e o contracheque escondido ficava em revisão para sempre.
	 */
	it(
		'os dois contracheques da renda formal aparecem, e a devolução não esconde o vivo',
		async () => {
			const { c, n, p } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			const doc = (
				tipo: 'RG_CPF' | 'COMPROVANTE_RESIDENCIA' | 'CONTRACHEQUE',
				situacao: string,
				dias: number,
			) =>
				criarDocumento({
					clienteId: c.id,
					negociacaoId: n.id,
					tipo,
					situacao: situacao as never,
					enviadoEm: diasAtras(dias, AGORA),
				})
			const rg = await doc('RG_CPF', 'APROVADO', 5)
			const residencia = await doc('COMPROVANTE_RESIDENCIA', 'AGUARDANDO_REVISAO', 5)
			const primeiro = await doc('CONTRACHEQUE', 'AGUARDANDO_REVISAO', 4)
			const segundo = await doc('CONTRACHEQUE', 'APROVADO', 3)
			// Uma devolução mais recente que os dois vivos não ocupa a vaga de nenhum deles.
			await doc('CONTRACHEQUE', 'DEVOLVIDO', 2)

			const tela = await ler(p.id)

			expect(tela.documentos.map(d => d.id)).toEqual([rg.id, residencia.id, segundo.id, primeiro.id])
			expect(tela.contagem.documentos).toBe(4)
		},
		LENTO,
	)

	/**
	 * O onboarding do app pede quatro contracheques ao cliente CLT (`DOCUMENTOS_EXIGIDOS`), mais que as
	 * duas vagas da leva: nenhum documento vivo pode ficar fora da lista, ou ninguém o abre para revisar.
	 */
	it(
		'todo documento vivo aparece, mesmo além das vagas do tipo',
		async () => {
			const { c, p } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			const vivos = []
			for (const dias of [4, 3, 2, 1])
				vivos.push(
					await criarDocumento({
						clienteId: c.id,
						tipo: 'CONTRACHEQUE',
						situacao: 'AGUARDANDO_REVISAO',
						enviadoEm: diasAtras(dias, AGORA),
					}),
				)

			const tela = await ler(p.id)

			expect(tela.documentos.map(d => d.id)).toEqual(vivos.map(d => d.id).reverse())
		},
		LENTO,
	)

	/**
	 * Task 54: "recebeu 8, mostra 7". A etapa "Documentos recebidos" contava todo arquivo que não
	 * estava subindo — o devolvido que já tem reenvio e o envio abandonado inclusive — enquanto a aba
	 * Documentos conta a lista. As duas dizem o mesmo número, e o número é o da lista.
	 */
	it(
		'a etapa "Documentos recebidos" conta os mesmos documentos que a aba lista',
		async () => {
			const { c, n, p } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			const doc = (tipo: string, situacao: string, dias: number, extra: Record<string, unknown> = {}) =>
				criarDocumento({
					clienteId: c.id,
					negociacaoId: n.id,
					origem: 'WHATSAPP',
					anexadoPor: CORRETOR_ID,
					tipo: tipo as never,
					situacao: situacao as never,
					enviadoEm: diasAtras(dias, AGORA),
					...extra,
				})
			// renda formal e informal: as oito vagas das duas levas, com os dois contracheques
			await doc('RG_CPF', 'APROVADO', 9)
			await doc('COMPROVANTE_RESIDENCIA', 'DEVOLVIDO', 9)
			await doc('COMPROVANTE_RESIDENCIA', 'AGUARDANDO_REVISAO', 6)
			await doc('CONTRACHEQUE', 'APROVADO', 8)
			await doc('CONTRACHEQUE', 'ABANDONADO', 8)
			await doc('CONTRACHEQUE', 'AGUARDANDO_REVISAO', 7)
			await doc('FGTS', 'APROVADO', 5)
			await doc('CERTIDAO_NASCIMENTO', 'APROVADO', 5)
			await doc('CERTIDAO_ESTADO_CIVIL', 'AGUARDANDO_REVISAO', 4)
			await doc('EXTRATO_BANCARIO', 'AGUARDANDO_REVISAO', 3, { anexadoPor: OUTRO_CORRETOR })

			const tela = await ler(p.id)

			expect(tela.documentos).toHaveLength(8)
			expect(tela.contagem.documentos).toBe(8)
			expect(tela.complemento.documentos).toEqual({ quantidade: 8, ultimoAnexadoPor: 'Outro Corretor' })
		},
		LENTO,
	)

	it(
		'o último a anexar é o do documento mais recente da lista, não o de um envio abandonado',
		async () => {
			const { c, n, p } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			await criarDocumento({
				clienteId: c.id,
				negociacaoId: n.id,
				tipo: 'RG_CPF',
				situacao: 'AGUARDANDO_REVISAO',
				anexadoPor: CORRETOR_ID,
				enviadoEm: diasAtras(3, AGORA),
			})
			await criarDocumento({
				clienteId: c.id,
				negociacaoId: n.id,
				tipo: 'FGTS',
				situacao: 'ABANDONADO',
				anexadoPor: OUTRO_CORRETOR,
				enviadoEm: diasAtras(1, AGORA),
			})

			const tela = await ler(p.id)

			expect(tela.complemento.documentos).toEqual({ quantidade: 1, ultimoAnexadoPor: 'Corretor de Teste' })
		},
		LENTO,
	)

	it('duas simulações no mesmo instante: a vigente é a de maior id (decisão 12)', async () => {
		const { p } = await processo('SIMULACAO')
		const em = diasAtras(1, AGORA)
		await criarSimulacao({
			id: '00000000-0000-4000-8000-000000000001',
			processoId: p.id,
			registradaPor: CORRESPONDENTE_ID,
			registradaEm: em,
		})
		await criarSimulacao({
			id: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
			processoId: p.id,
			registradaPor: CORRESPONDENTE_ID,
			registradaEm: em,
		})
		const { simulacoes } = await ler(p.id)
		expect(simulacoes.find(s => s.vigente)?.id).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
		expect(simulacoes.map(s => s.id)).toEqual([
			'ffffffff-ffff-4fff-bfff-ffffffffffff',
			'00000000-0000-4000-8000-000000000001',
		])
	})
	it('traz a negociação do processo, se ela ainda recebe anotação e as anotações dela (task 67)', async () => {
		const { n, p } = await processo('EM_ANALISE')
		await criarAnotacao({
			negociacaoId: n.id,
			autorId: CORRESPONDENTE_ID,
			autorPapel: 'CORRESPONDENTE',
			texto: 'Banco pediu a certidão atualizada',
		})

		const lido = await ler(p.id)

		expect([lido.negociacaoId, lido.podeAnotar]).toEqual([n.id, true])
		expect(lido.anotacoes).toMatchObject([
			{
				texto: 'Banco pediu a certidão atualizada',
				autor: 'Correspondente de Teste',
				papel: 'CORRESPONDENTE',
			},
		])
	})

	it('com a negociação encerrada, a C02 não oferece anotar', async () => {
		const { n, p } = await processo('CANCELADO', { encerradoEm: diasAtras(1, AGORA) })
		await db
			.update(negociacaoTabela)
			.set({ etapa: 'CANCELADA', encerradaEm: diasAtras(1, AGORA), acessoCorretorAte: AGORA })
			.where(eq(negociacaoTabela.id, n.id))

		expect((await ler(p.id)).podeAnotar).toBe(false)
	})

	it('traz o financeiro que o processo abriu na conformidade, e só o dele (task 69)', async () => {
		const { n, p } = await processo('CONFORME', { encerradoEm: diasAtras(1, AGORA) })
		expect((await ler(p.id)).financeiro).toBeNull()

		await criarFinanceiro({ negociacaoId: n.id, processoId: p.id, etapa: 'PREFEITURA_PAGOU' })
		expect((await ler(p.id)).financeiro).toMatchObject({
			negociacaoId: n.id,
			processoId: p.id,
			etapa: 'PREFEITURA_PAGOU',
			prefeituraPagouEm: '2026-09-20',
		})
	})

	it('traz o limite de arquivo da G05, para a C04 escrever "PDF · até N MB"', async () => {
		const { p } = await processo('SIMULACAO')
		expect((await ler(p.id)).limiteDeArquivoMb).toBe(10)
	})

	/**
	 * Task 92 (reunião de 08/10): o WhatsApp à vista em toda tela. A C02 passa a trazer o do cliente e o
	 * do corretor da negociação — antes o contato com o cliente era só pelo corretor.
	 */
	it('traz o WhatsApp do cliente e o do corretor da negociação, ou nulos', async () => {
		const { c, p } = await processo('SIMULACAO')
		await db.update(cliente).set({ telefone: '83999124477' }).where(eq(cliente.id, c.id))
		await db.update(usuario).set({ whatsapp: '83988887777' }).where(eq(usuario.id, CORRETOR_ID))

		const { processo: lido } = await ler(p.id)

		expect(lido.clienteWhatsapp).toBe('83999124477')
		expect(lido.corretorWhatsapp).toBe('83988887777')

		const { p: semNada } = await processo('SIMULACAO')
		await db.update(usuario).set({ whatsapp: null }).where(eq(usuario.id, CORRETOR_ID))
		const { processo: vazio } = await ler(semNada.id)
		expect(vazio.clienteWhatsapp).toBeNull()
		expect(vazio.corretorWhatsapp).toBeNull()
	})

	/**
	 * Task 89 (reunião de 08/10): o documento personalizado. O pedido sem arquivo aparece à parte, e o
	 * anexado entra na lista de documentos com o nome que alguém deu a ele, uma vaga por pedido.
	 */
	it(
		'o pedido de documento personalizado sem arquivo, e o anexado com o nome dele',
		async () => {
			const { c, n, p } = await processo('DOCUMENTOS_RECEBIDOS')
			const vaga = (nome: string, dias: number) => ({
				id: randomUUID(),
				clienteId: c.id,
				negociacaoId: n.id,
				nome,
				descricao: `descrição de ${nome}`,
				criadoPor: CORRESPONDENTE_ID,
				createdAt: diasAtras(dias, AGORA),
			})
			const pendente = vaga('Declaração do empregador', 3)
			const anexada = vaga('Certidão de casamento atualizada', 2)
			const outraAnexada = vaga('Comprovante de pensão', 1)
			await db.insert(documentoPersonalizado).values([pendente, anexada, outraAnexada])
			const doc = (v: typeof anexada) =>
				criarDocumento({
					clienteId: c.id,
					negociacaoId: n.id,
					tipo: 'PERSONALIZADO',
					situacao: 'AGUARDANDO_REVISAO',
					personalizadoId: v.id,
					nomePersonalizado: v.nome,
					descricaoPersonalizada: v.descricao,
					enviadoEm: diasAtras(1, AGORA),
				})
			const a = await doc(anexada)
			const b = await doc(outraAnexada)

			const tela = await ler(p.id)
			expect(tela.pedidos).toEqual([
				{
					id: pendente.id,
					nome: pendente.nome,
					descricao: pendente.descricao,
					pedidoEm: diasAtras(3, AGORA),
					pedidoPor: 'Correspondente de Teste',
					podeCancelar: true,
				},
			])
			// dois personalizados vivos na mesma negociação: uma vaga cada, os dois na lista, com o nome
			expect(tela.documentos.filter(d => d.tipo === 'PERSONALIZADO').map(d => [d.id, d.nome])).toEqual(
				expect.arrayContaining([
					[a.id, anexada.nome],
					[b.id, outraAnexada.nome],
				]),
			)
			expect(tela.podePedirDocumento).toBe(true)
		},
		LENTO,
	)

	/**
	 * Task 97: o correspondente cancela o pedido que ele fez, enquanto nenhum documento aponta para a vaga.
	 * O do corretor, e o que tem um envio parado, aparecem sem a ação.
	 */
	it(
		'"Cancelar pedido" só no pedido do correspondente sem nenhum arquivo',
		async () => {
			const { c, n, p } = await processo('DOCUMENTOS_RECEBIDOS')
			const vaga = (nome: string, criadoPor: string, dias: number) => ({
				id: randomUUID(),
				clienteId: c.id,
				negociacaoId: n.id,
				nome,
				descricao: `descrição de ${nome}`,
				criadoPor,
				createdAt: diasAtras(dias, AGORA),
			})
			const meu = vaga('Declaração do empregador', CORRESPONDENTE_ID, 3)
			const doCorretor = vaga('Certidão de casamento', CORRETOR_ID, 2)
			const comEnvioParado = vaga('Comprovante de pensão', CORRESPONDENTE_ID, 1)
			await db.insert(documentoPersonalizado).values([meu, doCorretor, comEnvioParado])
			await criarDocumento({
				clienteId: c.id,
				negociacaoId: n.id,
				tipo: 'PERSONALIZADO',
				situacao: 'ENVIANDO',
				personalizadoId: comEnvioParado.id,
				nomePersonalizado: comEnvioParado.nome,
				descricaoPersonalizada: comEnvioParado.descricao,
			})

			const tela = await ler(p.id)
			expect(tela.pedidos.map(v => [v.nome, v.podeCancelar])).toEqual([
				[meu.nome, true],
				[doCorretor.nome, false],
				[comEnvioParado.nome, false],
			])
		},
		LENTO,
	)
})
