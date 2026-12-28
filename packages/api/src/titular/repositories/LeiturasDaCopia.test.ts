import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import {
	acessoDocumento,
	cliente as clienteTable,
	consultaSerasa,
	conversa as conversaTable,
	dispositivo,
	documentoPersonalizado,
	eventoDocumento,
	eventoPedidoTitular,
	followUp,
	jornada,
	mensagem as mensagemTable,
	negociacao as negociacaoTabela,
	preAnalise,
} from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarAnotacao,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarEvento,
	criarInteresse,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarPedidoTitular,
	criarProcesso,
	criarRetorno,
	criarSimulacao,
	criarUnidade,
	criarVisita,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	truncar,
} from '@test/support'
/**
 * Um titular com algo em todas as seções. Os textos carregam a marca do titular para o teste do
 * vazamento: nada com a marca do outro pode aparecer na cópia deste.
 */
import { eq, sql } from 'drizzle-orm'
import { DrizzleLeiturasDaCopia } from './DrizzleLeiturasDaCopia'

const doCliente = (id: string) => ({ tipo: 'CLIENTE' as const, id })

/** Uma conversa da Duda ligada ao lead, com as mensagens na ordem dada. Nunca com o `mid` no texto. */
async function conversaDaDuda(
	leadId: string | null,
	marca: string,
	mensagens: { autor: 'PESSOA' | 'BOT' | 'EQUIPE'; texto: string; em?: Date }[] = [],
	dados: Partial<typeof conversaTable.$inferInsert> = {},
) {
	const id = randomUUID()
	await db.insert(conversaTable).values({
		id,
		canal: 'INSTAGRAM',
		contato: `igsid-${marca}`,
		estado: 'ENTREGUE',
		leadId,
		...dados,
	})
	for (const [i, m] of mensagens.entries()) {
		await db.insert(mensagemTable).values({
			id: randomUUID(),
			conversaId: id,
			autor: m.autor,
			texto: m.texto,
			idExterno: `mid-${marca}-${i}`,
			ecoMid: m.autor === 'BOT' ? `eco-${marca}-${i}` : null,
			em: m.em ?? new Date(`2026-11-0${i + 1}T12:00:00Z`),
		})
	}
	return id
}

async function titularCompleto(marca: string) {
	const cliente = await criarCliente({
		nome: `Titular ${marca}`,
		email: `${marca}@dw.com`,
		telefone: '83999990000',
		endereco: `Rua ${marca}, 1`,
		corretorId: CORRETOR_ID,
	})
	const leadDoTitular = await criarLead({ clienteId: cliente.id, estado: 'NOVO' })
	// a conversa com a Duda (D-33) leva a marca no contato, no interesse e no texto: entra no teste do vazamento
	await conversaDaDuda(leadDoTitular.id, marca, [{ autor: 'PESSOA', texto: `oi, aqui é ${marca}` }], {
		interesse: `2 quartos para ${marca}`,
	})
	// o que o "Novo lead" guarda (task 18) também é dado do titular
	await db.execute(
		sql`update lead set origem = 'INDICACAO', observacao = ${`indicada por ${marca}`},
			campanha = ${`campanha-${marca}`}, anuncio = 'video-01', link = ${`https://dw.com/?c=${marca}`},
			triagem = 'OUTRO', triagem_descricao = ${`triagem de ${marca}`}, triada_por = ${CORRETOR_ID}, triada_em = now()
			where cliente_id = ${cliente.id}`,
	)
	const unidade = await criarUnidade((await criarEmpreendimento({ nome: `Residencial ${marca}` })).id)
	const interesse = await criarInteresse({
		clienteId: cliente.id,
		unidadeId: unidade.id,
		observacao: `interesse de ${marca}`,
	})
	await criarVisita({
		interesseId: interesse.id,
		clienteId: cliente.id,
		unidadeId: unidade.id,
		inicioEm: new Date('2026-09-10T15:00:00Z'),
		local: `stand ${marca}`,
	})
	const negociacao = await criarNegociacao({
		clienteId: cliente.id,
		unidadeId: unidade.id,
		corretorId: CORRETOR_ID,
		correspondenteId: CORRESPONDENTE_ID,
		interesseId: interesse.id,
	})
	// A etapa personalizada da linha do tempo (task 67) é texto livre sobre o titular: entra na cópia.
	await criarAnotacao({
		negociacaoId: negociacao.id,
		autorId: CORRESPONDENTE_ID,
		autorPapel: 'CORRESPONDENTE',
		texto: `cartório com ${marca}`,
		em: new Date('2026-09-09T12:00:00Z'),
	})
	const processo = await criarProcesso({
		negociacaoId: negociacao.id,
		abertoPor: CORRESPONDENTE_ID,
		protocolo: marca,
	})
	await criarSimulacao({ processoId: processo.id, registradaPor: CORRESPONDENTE_ID })
	await criarRetorno({
		processoId: processo.id,
		registradoPor: CORRESPONDENTE_ID,
		descricao: `exigência ${marca}`,
		resolvidoEm: new Date('2026-09-08T12:00:00Z'),
		resolvidoPor: CORRESPONDENTE_ID,
	})
	const documento = await criarDocumento({
		clienteId: cliente.id,
		tipo: 'RG_CPF',
		situacao: 'DEVOLVIDO',
		motivoDevolucao: `foto ilegível de ${marca}`,
		nomeArquivo: `rg-${marca}.pdf`,
	})
	await criarDocumento({
		clienteId: cliente.id,
		tipo: 'FGTS',
		situacao: 'ENVIANDO',
		nomeArquivo: `fgts-${marca}.pdf`,
	})
	await db.insert(eventoDocumento).values({
		id: randomUUID(),
		documentoId: documento.id,
		usuarioId: CORRESPONDENTE_ID,
		acao: 'DOWNLOAD',
		finalidade: 'OUTRO',
		descricao: `cartório de ${marca}`,
	})
	await criarEvento({ acao: 'registrar_contato', clienteId: cliente.id, autorNome: `Autor ${marca}` })
	await db
		.insert(dispositivo)
		.values({ clienteId: cliente.id, token: `token-${marca}`, plataforma: 'ANDROID' })
	// A consulta é do CPF, sem cliente_id: a da Ana libera, a do Bruno bloqueia — a leitura da Ana não
	// pode trazer um BLOQUEADO.
	await db.insert(consultaSerasa).values({
		id: randomUUID(),
		cpf: cliente.cpf,
		resultado: marca === 'ana' ? 'LIBERADO' : 'BLOQUEADO',
		consultadaEm: new Date('2026-09-05T12:00:00Z'),
		validaAte: new Date('2026-10-05T12:00:00Z'),
		autorId: CORRETOR_ID,
		consentimento: true,
	})
	// A jornada e a concessão de acesso levam a marca também: são duas das seções que o teste de
	// vazamento precisa ver do segundo titular (review do #67).
	await db
		.insert(jornada)
		.values({ id: randomUUID(), clienteId: cliente.id, estado: `ETAPA_${marca.toUpperCase()}` })
	// A renda é do cliente desde a spec 2026-09-28; a cópia a mostra junto da jornada.
	await db
		.update(clienteTable)
		.set({
			rendaTipo: 'FORMAL_E_INFORMAL',
			rendaValorCentavos: 480000,
			estadoCivil: 'UNIAO_ESTAVEL',
			primeiroImovel: false,
		})
		.where(eq(clienteTable.id, cliente.id))
	await db.insert(acessoDocumento).values({
		id: randomUUID(),
		negociacaoId: negociacao.id,
		concedidoA: CORRETOR_ID,
		concedidoPor: ADMIN_ID,
		motivo: `acesso de ${marca}`,
		expiraEm: new Date(Date.now() + 24 * 60 * 60 * 1000),
	})
	const pedido = await criarPedidoTitular({
		clienteId: cliente.id,
		registradoPor: ADMIN_ID,
		tipo: 'COMPARTILHAMENTO',
		estado: 'RESPONDIDO',
		meioConfirmacao: 'CONTATO_CADASTRADO',
		encerradoEm: new Date(),
		respostaEmail: 'ENVIADO',
	})
	await db.insert(eventoPedidoTitular).values([
		{
			id: randomUUID(),
			pedidoId: pedido.id,
			tipo: 'COMENTARIO',
			autorId: ADMIN_ID,
			texto: `interno ${marca}`,
		},
		{
			id: randomUUID(),
			pedidoId: pedido.id,
			tipo: 'RESPONDIDO',
			autorId: ADMIN_ID,
			texto: `resposta ${marca}`,
		},
	])
	return cliente.id
}

describe('LeiturasDaCopia · tudo do titular, e só dele', () => {
	const leituras = new DrizzleLeiturasDaCopia()

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
	})
	afterAll(() => truncar(TABELAS))

	it('traz todas as seções do titular', async () => {
		const id = await titularCompleto('ana')
		const dados = await leituras.dadosDoTitular(doCliente(id))

		expect(dados?.cadastro).toMatchObject({
			nome: 'Titular ana',
			email: 'ana@dw.com',
			endereco: 'Rua ana, 1',
		})
		expect(dados?.lead).toHaveLength(1)
		expect(dados?.lead[0]).toMatchObject({
			origem: 'INDICACAO',
			observacao: 'indicada por ana',
			// a origem comercial da task 60 também é dado do titular
			campanha: 'campanha-ana',
			anuncio: 'video-01',
			link: 'https://dw.com/?c=ana',
			// a triagem da task 62 (o que se apurou do nome) é dado do titular
			triagem: 'OUTRO',
			triagemDescricao: 'triagem de ana',
		})
		expect(dados?.interesses[0]?.observacao).toBe('interesse de ana')
		expect(dados?.visitas[0]?.local).toBe('stand ana')
		expect(dados?.negociacoes[0]).toMatchObject({
			corretor: 'Corretor de Teste',
			correspondente: 'Correspondente de Teste',
			anotacoes: [
				{ texto: 'cartório com ana', autor: 'Correspondente de Teste', em: new Date('2026-09-09T12:00:00Z') },
			],
		})
		expect(dados?.financiamento[0]?.protocolo).toBe('ana')
		expect(dados?.financiamento[0]?.simulacoes).toEqual([
			{
				valorUnidade: '342000.00',
				rendaConsiderada: '6400.00',
				entrada: '42000.00',
				subsidio: '18500.00',
				valorFinanciado: '260200.00',
				parcela: '1847.00',
				prazoMeses: 360,
				em: expect.any(Date),
			},
		])
		expect(dados?.financiamento[0]?.retornos[0]).toMatchObject({
			descricao: 'exigência ana',
			resolvidoEm: new Date('2026-09-08T12:00:00Z'),
			resolvidoPor: 'Correspondente de Teste',
		})
		expect(dados?.documentos.find(d => d.tipo === 'RG_CPF')?.motivoDevolucao).toBe('foto ilegível de ana')
		expect(dados?.documentos).toHaveLength(2)
		expect(dados?.acessosAosDocumentos[0]).toMatchObject({
			quem: 'Correspondente de Teste',
			acao: 'DOWNLOAD',
			finalidade: 'OUTRO',
			descricao: 'cartório de ana',
		})
		expect(dados?.registroDeAcoes[0]).toMatchObject({ acao: 'registrar_contato', quem: 'Autor ana' })
		expect(dados?.aparelhos).toEqual([{ plataforma: 'ANDROID', registradoEm: expect.any(Date) }])
		expect(dados?.jornada.map(j => j.estado)).toEqual(['ETAPA_ANA'])
		// A renda é do cliente (spec 2026-09-28) e é dado pessoal: sai no cadastro, com o valor.
		expect(dados?.cadastro).toMatchObject({ renda: 'FORMAL_E_INFORMAL', rendaValorCentavos: 480000 })
		// O estado civil declarado (task 57) também é dado pessoal do cadastro.
		expect(dados?.cadastro.estadoCivil).toBe('UNIAO_ESTAVEL')
		// A resposta do primeiro imóvel (task 84) também: "não" é resposta, e não some.
		expect(dados?.cadastro.primeiroImovel).toBe(false)
		expect(dados?.consultasDeCredito).toEqual([
			{ em: new Date('2026-09-05T12:00:00Z'), resultado: 'LIBERADO', quem: 'Corretor de Teste' },
		])
		expect(dados?.concessoesDeAcesso).toEqual([
			{ quem: 'Corretor de Teste', motivo: 'acesso de ana', ate: expect.any(Date) },
		])
		expect(dados?.pedidos[0]?.respostas.map(r => r.texto)).toEqual(['resposta ana'])
		expect(dados?.conversas.map(c => c.mensagens.map(m => m.texto))).toEqual([['oi, aqui é ana']])
	})

	it('o zip leva só os arquivos que existem no storage', async () => {
		const dados = await leituras.dadosDoTitular(doCliente(await titularCompleto('ana')))
		expect(dados?.arquivos.map(a => a.nomeArquivo)).toEqual(['rg-ana.pdf'])
		expect(dados?.arquivos[0]?.chave).toMatch(/^documento\/[0-9a-f-]{36}$/)
	})

	it('não traz nada de outro titular, nem token, nem comentário interno', async () => {
		const ana = await titularCompleto('ana')
		await titularCompleto('bruno')

		const texto = JSON.stringify(await leituras.dadosDoTitular(doCliente(ana)))
		expect(texto).not.toContain('bruno')
		expect(texto).not.toContain('BRUNO')
		expect(texto).not.toContain('BLOQUEADO')
		expect(texto).not.toContain('token-ana')
		expect(texto).not.toContain('interno ana')
	})

	/**
	 * Decisão de LGPD do Pablo (30/09, specs das tasks 70 e 73): a venda é dado comercial da DW, não
	 * do titular. O VGV, a data do contrato, a comissão e quem vendeu não entram na cópia.
	 */
	it('a venda da negociação (VGV, contrato, comissão e vendedor) não entra na cópia', async () => {
		const cliente = await criarCliente({ nome: 'Titular com contrato', corretorId: CORRETOR_ID })
		const unidade = await criarUnidade((await criarEmpreendimento({ nome: 'Residencial Venda' })).id)
		await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: unidade.id,
			corretorId: CORRETOR_ID,
			etapa: 'CONTRATO_ASSINADO',
			contratoAssinadoEm: new Date('2026-09-10T12:00:00.000Z'),
			vgv: '287654.32',
			comissaoPercentual: '5.00',
			comissao: '14382.72',
			vendedorId: OUTRO_CORRETOR,
		})

		const dados = await leituras.dadosDoTitular(doCliente(cliente.id))

		expect(Object.keys(dados?.negociacoes[0] ?? {}).sort()).toEqual([
			'anotacoes',
			'correspondente',
			'corretor',
			'desde',
			'encerradaEm',
			'etapa',
			'imovel',
			'motivoEncerramento',
		])
		const texto = JSON.stringify(dados)
		for (const vazado of ['287654', '14382', 'Outro Corretor', OUTRO_CORRETOR, '2026-09-10']) {
			expect(texto).not.toContain(vazado)
		}
	})

	/**
	 * Task 89 (review da #222): o documento personalizado é dado do titular pelo nome que alguém deu a ele.
	 * Sem isto, a cópia dizia só "Documento personalizado", e o titular não sabia qual arquivo era.
	 */
	it('o documento personalizado vem com o nome da vaga, também em quem o acessou', async () => {
		const cliente = await criarCliente({ nome: 'Titular com pedido', corretorId: CORRETOR_ID })
		const unidade = await criarUnidade((await criarEmpreendimento({ nome: 'Residencial Pedido' })).id)
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: unidade.id,
			corretorId: CORRETOR_ID,
		})
		const vagaId = randomUUID()
		await db.insert(documentoPersonalizado).values({
			id: vagaId,
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			nome: 'Declaração do empregador',
			descricao: 'com o salário de setembro',
			criadoPor: CORRESPONDENTE_ID,
		})
		const arquivo = await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'PERSONALIZADO',
			situacao: 'APROVADO',
			personalizadoId: vagaId,
			nomePersonalizado: 'Declaração do empregador',
			descricaoPersonalizada: 'com o salário de setembro',
		})
		await db.insert(eventoDocumento).values({
			id: randomUUID(),
			documentoId: arquivo.id,
			usuarioId: CORRESPONDENTE_ID,
			acao: 'DOWNLOAD',
			finalidade: 'ENVIAR_CAIXA',
		})

		const dados = await leituras.dadosDoTitular(doCliente(cliente.id))

		expect(dados?.documentos[0]).toMatchObject({ tipo: 'PERSONALIZADO', nome: 'Declaração do empregador' })
		expect(dados?.acessosAosDocumentos[0]?.documento).toBe('Declaração do empregador')
	})

	/**
	 * Task 106.5, E-12: a pré-análise dá ao correspondente acesso aos documentos do onboarding. A cópia o lista com
	 * as concessões de acesso: a aberta sem prazo, a encerrada até quando encerrou. A pré-análise que nasceu órfã não
	 * deu acesso a ninguém; a que ficou órfã pela saída lista quem saiu (o teste "aberta com X, X sai (órfã)", abaixo).
	 */
	it('lista o correspondente da pré-análise entre quem ganhou acesso aos documentos', async () => {
		const aberta = await criarCliente({ nome: 'Titular da pré-análise' })
		await db.insert(preAnalise).values({
			id: randomUUID(),
			clienteId: aberta.id,
			correspondenteId: CORRESPONDENTE_ID,
			abertaEm: new Date('2026-10-20T12:00:00Z'),
		})
		const encerrada = await criarCliente({ nome: 'Titular da encerrada' })
		await db.insert(preAnalise).values({
			id: randomUUID(),
			clienteId: encerrada.id,
			correspondenteId: CORRESPONDENTE_ID,
			abertaEm: new Date('2026-10-20T12:00:00Z'),
			encerradaEm: new Date('2026-10-21T12:00:00Z'),
		})
		const orfa = await criarCliente({ nome: 'Titular da órfã' })
		await db
			.insert(preAnalise)
			.values({ id: randomUUID(), clienteId: orfa.id, correspondenteId: null, abertaEm: new Date() })

		const motivo = 'Pré-análise dos documentos enviados pelo app'
		expect((await leituras.dadosDoTitular(doCliente(aberta.id)))?.concessoesDeAcesso).toEqual([
			{ quem: 'Correspondente de Teste', motivo, ate: null },
		])
		expect((await leituras.dadosDoTitular(doCliente(encerrada.id)))?.concessoesDeAcesso).toEqual([
			{ quem: 'Correspondente de Teste', motivo, ate: new Date('2026-10-21T12:00:00Z') },
		])
		expect((await leituras.dadosDoTitular(doCliente(orfa.id)))?.concessoesDeAcesso).toEqual([])
	})

	/**
	 * Revisão da branch da task 106.5 (LGPD): a linha da pré-análise é uma por cliente e se sobrescreve. Quem teve o
	 * acesso antes de uma troca sai dos eventos de auditoria do cliente (`dados.preAnalise`) e da saída do
	 * correspondente (`preAnalisesOrfas`), com o fim do acesso. O "Outro Corretor" faz o papel do segundo correspondente.
	 */
	describe('quem teve o acesso pela pré-análise antes de a linha mudar', () => {
		const motivo = 'Pré-análise dos documentos enviados pelo app'
		const t = (dia: number) => new Date(`2026-10-${dia}T12:00:00Z`)
		const troca = (antes: string | null, depois: string | null) => ({
			preAnalise: { correspondenteAntes: antes, correspondenteDepois: depois },
		})

		it('aberta com X, X sai (órfã), atribuída a Y: X e Y na cópia, e a saída de X não vaza a outro cliente', async () => {
			const c = await criarCliente({ nome: 'Titular da troca' })
			const vizinho = await criarCliente({ nome: 'Titular vizinho' })
			const terceiro = await criarCliente({ nome: 'Titular de fora da saída' })
			// a perda do terceiro, num evento dele: não entra na cópia de C
			await criarEvento({
				acao: 'recusar_pre_aprovacao',
				clienteId: terceiro.id,
				em: t(13),
				dados: { motivo: 'renda', ...troca(CORRESPONDENTE_ID, null) },
			})
			await criarEvento({
				acao: 'enviar_para_analise',
				clienteId: c.id,
				em: t(10),
				dados: { repetida: false, ...troca(null, CORRESPONDENTE_ID) },
			})
			await criarEvento({
				acao: 'desativar_usuario',
				entidade: 'usuario',
				entidadeId: CORRESPONDENTE_ID,
				clienteId: null,
				em: t(11),
				dados: { ativo: false, preAnalisesOrfas: [c.id, vizinho.id] },
			})
			await criarEvento({
				acao: 'confirmar_documento_do_onboarding',
				clienteId: c.id,
				em: t(12),
				dados: { tipo: 'RG_CPF', situacao: 'ENVIADO', retomada: false, ...troca(null, OUTRO_CORRETOR) },
			})
			await db
				.insert(preAnalise)
				.values({ id: randomUUID(), clienteId: c.id, correspondenteId: OUTRO_CORRETOR, abertaEm: t(10) })

			expect((await leituras.dadosDoTitular(doCliente(c.id)))?.concessoesDeAcesso).toEqual([
				{ quem: 'Correspondente de Teste', motivo, ate: t(11) },
				{ quem: 'Outro Corretor', motivo, ate: null },
			])
			// o vizinho está na mesma saída: perdeu o X nela, e não leva o Y de C
			expect((await leituras.dadosDoTitular(doCliente(vizinho.id)))?.concessoesDeAcesso).toEqual([
				{ quem: 'Correspondente de Teste', motivo, ate: t(11) },
			])
			// o terceiro não está na lista da saída: só a perda do evento dele
			expect((await leituras.dadosDoTitular(doCliente(terceiro.id)))?.concessoesDeAcesso).toEqual([
				{ quem: 'Correspondente de Teste', motivo, ate: t(13) },
			])
		})

		it('encerrada com X, reaberta órfã e encerrada órfã: X na cópia, e a linha sem correspondente não esconde a trilha', async () => {
			const c = await criarCliente({ nome: 'Titular da órfã encerrada' })
			await criarEvento({
				acao: 'enviar_para_analise',
				clienteId: c.id,
				em: t(10),
				dados: { repetida: false, ...troca(null, CORRESPONDENTE_ID) },
			})
			await criarEvento({
				acao: 'recusar_pre_aprovacao',
				clienteId: c.id,
				em: t(11),
				dados: { motivo: 'renda', ...troca(CORRESPONDENTE_ID, null) },
			})
			await criarEvento({
				acao: 'liberar_pre_aprovacao_recusada',
				clienteId: c.id,
				em: t(12),
				dados: {
					motivo: 'conversou',
					preAnalise: { correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: true },
				},
			})
			await criarEvento({
				acao: 'abrir_processo_caixa',
				clienteId: c.id,
				em: t(13),
				dados: { etapa: 'DOCUMENTOS_RECEBIDOS', ...troca(null, null) },
			})
			// a reabertura com a hora da API (`aberta_em`) no mesmo instante da perda de X, que tem a hora do banco
			// (`em`): o evento de X não é o encerramento desta linha, que não tem correspondente
			await db.insert(preAnalise).values({
				id: randomUUID(),
				clienteId: c.id,
				correspondenteId: null,
				abertaEm: t(11),
				encerradaEm: t(13),
			})

			expect((await leituras.dadosDoTitular(doCliente(c.id)))?.concessoesDeAcesso).toEqual([
				{ quem: 'Correspondente de Teste', motivo, ate: t(11) },
			])
		})

		it('encerrada com X e reaberta com Y: X e Y na cópia', async () => {
			const c = await criarCliente({ nome: 'Titular da reabertura' })
			await criarEvento({
				acao: 'enviar_para_analise',
				clienteId: c.id,
				em: t(10),
				dados: { repetida: false, ...troca(null, CORRESPONDENTE_ID) },
			})
			await criarEvento({
				acao: 'recusar_pre_aprovacao',
				clienteId: c.id,
				em: t(11),
				dados: { motivo: 'renda', ...troca(CORRESPONDENTE_ID, null) },
			})
			await criarEvento({
				acao: 'liberar_pre_aprovacao_recusada',
				clienteId: c.id,
				em: t(12),
				dados: { motivo: 'conversou', ...troca(null, OUTRO_CORRETOR) },
			})
			await db
				.insert(preAnalise)
				.values({ id: randomUUID(), clienteId: c.id, correspondenteId: OUTRO_CORRETOR, abertaEm: t(12) })

			expect((await leituras.dadosDoTitular(doCliente(c.id)))?.concessoesDeAcesso).toEqual([
				{ quem: 'Correspondente de Teste', motivo, ate: t(11) },
				{ quem: 'Outro Corretor', motivo, ate: null },
			])
		})

		it('encerrada com X, reaberta com X e encerrada de novo: dois períodos de X, sem repetir o último', async () => {
			const c = await criarCliente({ nome: 'Titular de duas aberturas' })
			await criarEvento({
				acao: 'enviar_para_analise',
				clienteId: c.id,
				em: t(10),
				dados: { repetida: false, ...troca(null, CORRESPONDENTE_ID) },
			})
			await criarEvento({
				acao: 'recusar_pre_aprovacao',
				clienteId: c.id,
				em: t(11),
				dados: { motivo: 'renda', ...troca(CORRESPONDENTE_ID, null) },
			})
			await criarEvento({
				acao: 'liberar_pre_aprovacao_recusada',
				clienteId: c.id,
				em: t(12),
				dados: { motivo: 'conversou', ...troca(null, CORRESPONDENTE_ID) },
			})
			await criarEvento({
				acao: 'abrir_processo_caixa',
				clienteId: c.id,
				em: t(13),
				dados: { etapa: 'DOCUMENTOS_RECEBIDOS', ...troca(CORRESPONDENTE_ID, null) },
			})
			await db.insert(preAnalise).values({
				id: randomUUID(),
				clienteId: c.id,
				correspondenteId: CORRESPONDENTE_ID,
				abertaEm: t(12),
				encerradaEm: t(13),
			})

			expect((await leituras.dadosDoTitular(doCliente(c.id)))?.concessoesDeAcesso).toEqual([
				{ quem: 'Correspondente de Teste', motivo, ate: t(11) },
				{ quem: 'Correspondente de Teste', motivo, ate: t(13) },
			])
		})
	})

	it('seção vazia é lista vazia, e cliente que não existe é null', async () => {
		const sozinho = await criarCliente({ nome: 'Sem histórico' })
		const dados = await leituras.dadosDoTitular(doCliente(sozinho.id))
		expect(dados?.negociacoes).toEqual([])
		expect(dados?.arquivos).toEqual([])
		expect(await leituras.dadosDoTitular(doCliente(randomUUID()))).toBeNull()
	})

	/**
	 * Review da #185: a análise de crédito (task 65) é sobre o titular — o resultado, a condição e
	 * quando. Quem registrou fica de fora, como o autor da simulação.
	 */
	/** Task 71: o follow-up mensal diz por que e quando a equipe volta a procurar o titular. */
	it('traz o follow-up mensal, com o motivo, o próximo contato e o encerramento', async () => {
		const cliente = await criarCliente({ nome: 'Titular do follow-up', corretorId: CORRETOR_ID })
		const unidade = await criarUnidade((await criarEmpreendimento({ nome: 'Residencial Follow' })).id)
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: unidade.id,
			corretorId: CORRETOR_ID,
		})
		// a negociação é de antes dos follow-ups: nenhum deles foi retomado
		await db
			.update(negociacaoTabela)
			.set({ createdAt: new Date('2026-08-01T12:00:00Z') })
			.where(eq(negociacaoTabela.id, negociacao.id))
		const criado = new Date('2026-09-01T12:00:00Z')
		const encerrado = new Date('2026-09-20T12:00:00Z')
		await db.insert(followUp).values([
			{
				id: randomUUID(),
				clienteId: cliente.id,
				negociacaoId: negociacao.id,
				motivo: 'DESISTENCIA_PELA_PARCELA',
				estado: 'ENCERRADO',
				proximoContatoEm: '2026-10-01',
				contatos: 1,
				ultimoContatoEm: encerrado,
				encerramento: 'SEM_INTERESSE',
				criadoEm: criado,
				encerradoEm: encerrado,
			},
			{
				id: randomUUID(),
				clienteId: cliente.id,
				negociacaoId: negociacao.id,
				motivo: 'DESISTENCIA_PELA_PARCELA',
				estado: 'ATIVO',
				proximoContatoEm: '2026-10-21',
				criadoEm: encerrado,
			},
		])

		const dados = await leituras.dadosDoTitular(doCliente(cliente.id))

		expect(dados?.followUps).toEqual([
			{
				motivo: 'DESISTENCIA_PELA_PARCELA',
				estado: 'ENCERRADO',
				proximoContatoEm: '2026-10-01',
				contatos: 1,
				desde: criado,
				encerradoEm: encerrado,
				encerramento: 'SEM_INTERESSE',
				retomado: false,
			},
			{
				motivo: 'DESISTENCIA_PELA_PARCELA',
				estado: 'ATIVO',
				proximoContatoEm: '2026-10-21',
				contatos: 0,
				desde: encerrado,
				encerradoEm: null,
				encerramento: null,
				retomado: false,
			},
		])
		expect((await leituras.dadosDoTitular(doCliente(await titularCompleto('ana'))))?.followUps).toEqual([])
	})

	/**
	 * Review da #191: o follow-up retomado (o cliente voltou a negociar) continua `ATIVO` no banco até outro
	 * o encerrar, mas saiu de toda fila. A cópia não pode dizer "próximo contato" dele.
	 */
	it('o follow-up ativo de cliente que voltou a negociar vem retomado', async () => {
		const cliente = await criarCliente({ nome: 'Titular que voltou', corretorId: CORRETOR_ID })
		const unidade = await criarUnidade((await criarEmpreendimento({ nome: 'Residencial Volta' })).id)
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: unidade.id,
			corretorId: CORRETOR_ID,
		})
		await db
			.update(negociacaoTabela)
			.set({ createdAt: new Date('2026-08-01T12:00:00Z') })
			.where(eq(negociacaoTabela.id, negociacao.id))
		await db.insert(followUp).values({
			id: randomUUID(),
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			motivo: 'DESISTENCIA_PELA_PARCELA',
			estado: 'ATIVO',
			proximoContatoEm: '2026-10-21',
			criadoEm: new Date('2026-09-01T12:00:00Z'),
		})
		// o processo da Caixa aberto depois do follow-up: o cliente voltou a negociar
		await criarProcesso({ negociacaoId: negociacao.id, abertoPor: CORRESPONDENTE_ID })

		const dados = await leituras.dadosDoTitular(doCliente(cliente.id))

		expect(dados?.followUps.map(f => [f.estado, f.retomado])).toEqual([['ATIVO', true]])
	})

	it('o processo traz a análise de crédito, com a condição e a descrição (task 96)', async () => {
		const cliente = await criarCliente({ nome: 'Titular do crédito', corretorId: CORRETOR_ID })
		const unidade = await criarUnidade((await criarEmpreendimento({ nome: 'Residencial Crédito' })).id)
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: unidade.id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
		})
		const em = new Date('2026-09-28T15:00:00Z')
		await criarProcesso({
			negociacaoId: negociacao.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'CREDITO_NAO_APROVADO',
			encerradoEm: em,
			creditoResultado: 'CONDICIONADO',
			creditoCondicao: 'Entrada mínima de R$ 20 mil',
			creditoEm: em,
			creditoPor: CORRESPONDENTE_ID,
			creditoDescricao: 'Consulta no sistema do banco',
		})
		await criarProcesso({ negociacaoId: negociacao.id, abertoPor: CORRESPONDENTE_ID })

		const dados = await leituras.dadosDoTitular(doCliente(cliente.id))

		expect(dados?.financiamento.map(p => [p.etapa, p.credito])).toEqual([
			[
				'CREDITO_NAO_APROVADO',
				{
					resultado: 'CONDICIONADO',
					condicao: 'Entrada mínima de R$ 20 mil',
					em,
					descricao: 'Consulta no sistema do banco',
				},
			],
			['DOCUMENTOS_RECEBIDOS', null],
		])
	})
})

describe('LeiturasDaCopia · o lead da página de captura (task 75)', () => {
	const leituras = new DrizzleLeiturasDaCopia()
	const doLead = (id: string) => ({ tipo: 'LEAD' as const, id })

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
	})
	afterAll(() => truncar(TABELAS))

	it('o lead sem cliente: o nome e o WhatsApp, a origem, a triagem, o que se fez com ele e os pedidos', async () => {
		const capturado = await criarLeadDaCaptura({
			nome: 'Carla da Captura',
			telefone: '83998765432',
			origem: 'INSTAGRAM',
			campanha: 'campanha-carla',
			triagem: 'NOME_SUJO',
			triagemDescricao: 'protesto de carla',
			triadaPor: ADMIN_ID,
			triadaEm: new Date(),
		})
		await criarEvento({ acao: 'capturar_lead', entidade: 'lead', entidadeId: capturado.id, autorNome: null })
		await criarEvento({
			acao: 'triar_lead',
			entidade: 'lead',
			entidadeId: capturado.id,
			autorNome: 'Gerente',
		})
		const pedido = await criarPedidoTitular({
			leadId: capturado.id,
			clienteId: null,
			registradoPor: ADMIN_ID,
		})
		await criarEvento({ acao: 'registrar_pedido_titular', entidade: 'pedido_titular', entidadeId: pedido.id })
		// de outro titular: não entra
		const outro = await criarLeadDaCaptura({ nome: 'Outra pessoa' })
		await criarEvento({ acao: 'enviar_lead', entidade: 'lead', entidadeId: outro.id })

		const dados = await leituras.dadosDoTitular(doLead(capturado.id))

		expect(dados?.cadastro).toMatchObject({
			nome: 'Carla da Captura',
			cpf: null,
			email: null,
			telefone: '83998765432',
			origem: 'CAPTURA',
		})
		expect(dados?.lead).toEqual([
			expect.objectContaining({
				origem: 'INSTAGRAM',
				campanha: 'campanha-carla',
				triagem: 'NOME_SUJO',
				triagemDescricao: 'protesto de carla',
				nome: 'Carla da Captura',
				telefone: '83998765432',
			}),
		])
		expect(dados?.registroDeAcoes.map(a => a.acao).sort()).toEqual([
			'capturar_lead',
			'registrar_pedido_titular',
			'triar_lead',
		])
		expect(dados?.pedidos).toHaveLength(1)
		expect(dados?.negociacoes).toEqual([])
		expect(dados?.arquivos).toEqual([])
		expect(JSON.stringify(dados)).not.toContain('Outra pessoa')
		expect(await leituras.dadosDoTitular(doLead(randomUUID()))).toBeNull()
	})

	it('o lead que já ganhou cliente é lido pelo cliente', async () => {
		const c = await criarCliente({ nome: 'Carla Cliente' })
		const capturado = await criarLeadDaCaptura({ nome: 'Carla da Captura' })
		await db.execute(sql`update lead set cliente_id = ${c.id} where id = ${capturado.id}`)

		const dados = await leituras.dadosDoTitular(doLead(capturado.id))

		expect(dados?.cadastro.nome).toBe('Carla Cliente')
		expect(dados?.lead[0]?.nome).toBe('Carla da Captura')
	})

	it('a cópia do cliente leva o que se fez no lead antes do vínculo, inclusive o do lead fundido', async () => {
		const c = await criarCliente({ nome: 'Carla Cliente' })
		const vinculado = await criarLead({ clienteId: c.id })
		const fundido = randomUUID()
		// antes do vínculo, sem cliente no evento: a captura, e o pedido que passou ao cliente
		await criarEvento({ acao: 'capturar_lead', entidade: 'lead', entidadeId: vinculado.id })
		await criarEvento({ acao: 'triar_lead', entidade: 'lead', entidadeId: fundido })
		const pedido = await criarPedidoTitular({ clienteId: c.id, registradoPor: ADMIN_ID })
		await criarEvento({ acao: 'registrar_pedido_titular', entidade: 'pedido_titular', entidadeId: pedido.id })
		await criarEvento({
			acao: 'vincular_lead',
			entidade: 'lead',
			entidadeId: vinculado.id,
			clienteId: c.id,
			dados: { leadDaCapturaId: fundido },
		})
		// de outro lead: não entra
		await criarEvento({ acao: 'enviar_lead', entidade: 'lead', entidadeId: randomUUID() })

		const dados = await leituras.dadosDoTitular(doCliente(c.id))

		expect(dados?.registroDeAcoes.map(a => a.acao).sort()).toEqual([
			'capturar_lead',
			'registrar_pedido_titular',
			'triar_lead',
			'vincular_lead',
		])
	})
})

describe('LeiturasDaCopia · a conversa com a Duda (D-33)', () => {
	const leituras = new DrizzleLeiturasDaCopia()
	const doLead = (id: string) => ({ tipo: 'LEAD' as const, id })

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
	})
	afterAll(() => truncar(TABELAS))

	it('do cliente: o que a Duda anotou, o anúncio e as mensagens das três vozes, sem o mid da Meta', async () => {
		const c = await criarCliente({ nome: 'Carla' })
		const lead = await criarLead({ clienteId: c.id })
		await conversaDaDuda(
			lead.id,
			'carla',
			[
				{ autor: 'PESSOA', texto: 'quero um apê' },
				{ autor: 'BOT', texto: 'Qual a renda da família?' },
				{ autor: 'EQUIPE', texto: 'Oi, sou o corretor' },
			],
			{
				estado: 'COM_PESSOA',
				comPessoaDesde: new Date('2026-11-03T12:00:00Z'),
				rendaCentavos: 480000,
				carteiraAssinada: true,
				fgts: false,
				restricaoNoNome: false,
				nome: 'Carla Souza',
				telefone: '83998765432',
				interesse: '2 quartos em Mangabeira',
				anuncioId: '120210',
				anuncioTitulo: 'Mangabeira 2 quartos',
				perfilNome: 'Carla',
				perfilUsername: 'carla.m',
				chamadoEm: new Date('2026-11-03T12:00:00Z'),
				chamadoMotivo: 'Quis negociar o valor da entrada',
			},
		)
		// a segunda começou depois: sai depois
		await conversaDaDuda(lead.id, 'carla-whats', [{ autor: 'PESSOA', texto: 'sou eu de novo' }], {
			canal: 'WHATSAPP',
			estado: 'QUALIFICANDO',
		})

		const dados = await leituras.dadosDoTitular(doCliente(c.id))

		expect(dados?.conversas).toEqual([
			{
				canal: 'INSTAGRAM',
				contato: 'igsid-carla',
				estado: 'COM_PESSOA',
				desde: expect.any(Date),
				anuncio: '120210 · Mangabeira 2 quartos',
				nome: 'Carla Souza',
				telefone: '83998765432',
				rendaCentavos: 480000,
				carteiraAssinada: true,
				fgts: false,
				restricaoNoNome: false,
				interesse: '2 quartos em Mangabeira',
				perfil: 'Carla (@carla.m)',
				motivoDoChamado: 'Quis negociar o valor da entrada',
				mensagens: [
					{ autor: 'PESSOA', texto: 'quero um apê', em: new Date('2026-11-01T12:00:00Z') },
					{ autor: 'BOT', texto: 'Qual a renda da família?', em: new Date('2026-11-02T12:00:00Z') },
					{ autor: 'EQUIPE', texto: 'Oi, sou o corretor', em: new Date('2026-11-03T12:00:00Z') },
				],
			},
			expect.objectContaining({
				canal: 'WHATSAPP',
				contato: 'igsid-carla-whats',
				anuncio: null,
				fgts: null,
				perfil: null,
			}),
		])
		const texto = JSON.stringify(dados)
		for (const interno of ['mid-carla', 'eco-carla']) expect(texto).not.toContain(interno)
	})

	it('do lead sem cliente: a conversa dele, e não a de outro lead nem a sem lead, ainda que do mesmo WhatsApp', async () => {
		const lead = await criarLeadDaCaptura({ nome: 'Carla', telefone: '83998765432' })
		await conversaDaDuda(lead.id, 'dela', [{ autor: 'PESSOA', texto: 'oi' }], { telefone: '83998765432' })
		const outro = await criarLeadDaCaptura({ nome: 'Bia', telefone: '83911112222' })
		await conversaDaDuda(outro.id, 'da-bia', [{ autor: 'PESSOA', texto: 'de outra' }])
		await conversaDaDuda(null, 'solta', [{ autor: 'PESSOA', texto: 'sem lead' }], { telefone: '83998765432' })

		const dados = await leituras.dadosDoTitular(doLead(lead.id))

		expect(dados?.conversas.map(c => c.contato)).toEqual(['igsid-dela'])
		const texto = JSON.stringify(dados)
		expect(texto).not.toContain('de outra')
		expect(texto).not.toContain('sem lead')
	})

	it('o pedido feito ainda como lead, que já ganhou cliente: a conversa vem pelo cliente', async () => {
		const c = await criarCliente({ nome: 'Carla Cliente' })
		const capturado = await criarLeadDaCaptura({ nome: 'Carla da Captura' })
		await db.execute(sql`update lead set cliente_id = ${c.id} where id = ${capturado.id}`)
		await conversaDaDuda(capturado.id, 'antes', [{ autor: 'PESSOA', texto: 'antes do cadastro' }])

		const dados = await leituras.dadosDoTitular(doLead(capturado.id))

		expect(dados?.conversas.map(c => c.mensagens[0]?.texto)).toEqual(['antes do cadastro'])
	})

	it('três mensagens do bot no mesmo milissegundo saem na ordem em que foram gravadas', async () => {
		const lead = await criarLeadDaCaptura({ nome: 'Carla' })
		const mesmo = new Date('2026-11-05T12:00:00Z')
		const partes = ['primeira', 'segunda', 'terceira', 'quarta', 'quinta'].map(texto => ({
			autor: 'BOT' as const,
			texto,
			em: mesmo,
		}))
		await conversaDaDuda(lead.id, 'partes', partes)

		const dados = await leituras.dadosDoTitular(doLead(lead.id))

		expect(dados?.conversas[0]?.mensagens.map(m => m.texto)).toEqual([
			'primeira',
			'segunda',
			'terceira',
			'quarta',
			'quinta',
		])
	})

	it('a mensagem que chegou atrasada sai pela hora dela, como o PDF a imprime', async () => {
		const lead = await criarLeadDaCaptura({ nome: 'Carla' })
		await conversaDaDuda(lead.id, 'atraso', [
			{ autor: 'BOT', texto: 'resposta da Duda', em: new Date('2026-11-05T12:00:05Z') },
			{ autor: 'EQUIPE', texto: 'escrita antes, gravada depois', em: new Date('2026-11-05T12:00:03Z') },
		])

		const dados = await leituras.dadosDoTitular(doLead(lead.id))

		expect(dados?.conversas[0]?.mensagens.map(m => m.texto)).toEqual([
			'escrita antes, gravada depois',
			'resposta da Duda',
		])
	})

	it('sem conversa, a lista vem vazia', async () => {
		const c = await criarCliente({ nome: 'Sem Duda' })
		expect((await leituras.dadosDoTitular(doCliente(c.id)))?.conversas).toEqual([])
	})
})
