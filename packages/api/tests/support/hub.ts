import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import {
	anotacaoDaNegociacao,
	anuncioDaMeta,
	campanhaDeAnuncio,
	cliente,
	convite,
	documento,
	empreendimento,
	eventoAuditoria,
	financeiro,
	gastoDiario,
	interesse,
	lead,
	leituraDaMeta,
	negociacao,
	pedidoTitular,
	processoCaixa,
	retornoCaixa,
	simulacao,
	solicitacao,
	unidade,
	unidadeHistorico,
	usuario,
	visita,
} from '@shared/db/drizzle/schema'
import { semearContaDeAcesso } from './semear'

/**
 * Construtores de linha para os testes do lado de leitura (`hub/`). Inserem direto na tabela,
 * sem passar por entidade: o que se testa ali é a consulta, e o dado precisa estar exatamente
 * no estado que o teste descreve — inclusive datas no passado, que nenhuma entidade deixa
 * escrever.
 */

let sequencia = 0
const proximo = () => ++sequencia

export async function criarEmpreendimento(dados: Partial<typeof empreendimento.$inferInsert> = {}) {
	const [linha] = await db
		.insert(empreendimento)
		.values({
			id: randomUUID(),
			nome: `Empreendimento ${proximo()}`,
			endereco: {
				logradouro: 'Rua A',
				numero: '1',
				bairro: 'Centro',
				cidade: 'João Pessoa',
				uf: 'PB',
				cep: '58000000',
			},
			descricao: 'descrição',
			caracteristicas: [],
			galeria: [],
			publicado: true,
			...dados,
		})
		.returning()
	return linha as typeof empreendimento.$inferSelect
}

export async function criarUnidade(
	empreendimentoId: string,
	dados: Partial<typeof unidade.$inferInsert> = {},
) {
	const [linha] = await db
		.insert(unidade)
		.values({
			id: randomUUID(),
			empreendimentoId,
			bloco: 'T1',
			numero: String(100 + proximo()),
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: '48.00',
			valor: '180000.00',
			...dados,
		})
		.returning()
	return linha as typeof unidade.$inferSelect
}

export async function criarCliente(dados: Partial<typeof cliente.$inferInsert> = {}) {
	const n = proximo()
	const [linha] = await db
		.insert(cliente)
		.values({ id: randomUUID(), cpf: String(10000000000 + n).slice(0, 11), nome: `Cliente ${n}`, ...dados })
		.returning()
	return linha as typeof cliente.$inferSelect
}

export async function criarInteresse(
	dados: typeof interesse.$inferInsert extends infer T
		? Partial<T> & { clienteId: string; unidadeId: string | null }
		: never,
) {
	const [linha] = await db
		.insert(interesse)
		.values({ id: randomUUID(), ...dados })
		.returning()
	return linha as typeof interesse.$inferSelect
}

export async function criarNegociacao(
	dados: Partial<typeof negociacao.$inferInsert> & {
		clienteId: string
		unidadeId: string | null
		corretorId: string
	},
) {
	const interesseId =
		dados.interesseId ??
		(
			await criarInteresse({
				clienteId: dados.clienteId,
				unidadeId: dados.unidadeId,
				// sem unidade (task 93), o interesse aponta o mesmo empreendimento e a mesma preferência
				...(dados.unidadeId
					? {}
					: { empreendimentoId: dados.empreendimentoId, preferenciaAndar: dados.preferenciaAndar }),
				estado: 'CONVERTIDO',
			})
		).id
	/**
	 * Encerrada sem data de acesso recebe a que o backfill da migration 0024 daria (30 dias depois
	 * do fim): o `CHECK` exige as duas juntas, e o teste que se importa com o prazo passa a sua.
	 */
	const acessoCorretorAte =
		dados.acessoCorretorAte ??
		(dados.encerradaEm ? new Date(new Date(dados.encerradaEm).getTime() + 30 * 24 * 60 * 60 * 1000) : null)
	/**
	 * O contrato nasce com o vendedor, o corretor da negociação (task 73), como a assinatura da API
	 * grava. Quem precisa do contrato sem vendedor (o backfill da 0062) passa `vendedorId: null`.
	 */
	const vendedorId =
		'vendedorId' in dados ? dados.vendedorId : dados.contratoAssinadoEm ? dados.corretorId : null
	const [linha] = await db
		.insert(negociacao)
		.values({ id: randomUUID(), ...dados, acessoCorretorAte, interesseId, vendedorId })
		.returning()
	return linha as typeof negociacao.$inferSelect
}

export async function criarSolicitacao(
	dados: Partial<typeof solicitacao.$inferInsert> & {
		negociacaoId: string
		solicitanteId: string
		tipo: 'TROCA_DE_UNIDADE' | 'CANCELAMENTO' | 'LIBERACAO_DE_ACESSO'
	},
) {
	const [linha] = await db
		.insert(solicitacao)
		.values({ id: randomUUID(), motivo: 'motivo', ...dados })
		.returning()
	return linha as typeof solicitacao.$inferSelect
}

/**
 * Um processo na etapa pedida. As etapas da análise de crédito (task 65) pedem o resultado
 * (`processo_caixa_credito_etapa_check`): sem ele no `dados`, vai aprovado em `ANALISE_CREDITO` e
 * recusado em `CREDITO_NAO_APROVADO`, registrado por quem abriu. As outras etapas seguem sem crédito,
 * como o processo aberto antes da task.
 */
export async function criarProcesso(
	dados: Partial<typeof processoCaixa.$inferInsert> & { negociacaoId: string; abertoPor: string },
) {
	const resultado: 'APROVADO_30' | 'RECUSADO' | null =
		dados.etapa === 'ANALISE_CREDITO'
			? 'APROVADO_30'
			: dados.etapa === 'CREDITO_NAO_APROVADO'
				? 'RECUSADO'
				: null
	const credito: Partial<typeof processoCaixa.$inferInsert> =
		resultado && !dados.creditoResultado
			? { creditoResultado: resultado, creditoEm: new Date(), creditoPor: dados.abertoPor }
			: {}
	const [linha] = await db
		.insert(processoCaixa)
		.values({ id: randomUUID(), etapa: 'DOCUMENTOS_RECEBIDOS', ...credito, ...dados })
		.returning()
	return linha as typeof processoCaixa.$inferSelect
}

export async function criarLead(dados: Partial<typeof lead.$inferInsert> & { clienteId: string }) {
	const [linha] = await db
		.insert(lead)
		.values({ id: randomUUID(), estado: 'NOVO', ...dados })
		.returning()
	return linha as typeof lead.$inferSelect & { clienteId: string }
}

/** O lead da página de captura (task 60): sem cliente, com nome e WhatsApp. */
export async function criarLeadDaCaptura(dados: Partial<typeof lead.$inferInsert> = {}) {
	const [linha] = await db
		.insert(lead)
		.values({
			id: randomUUID(),
			estado: 'NOVO',
			nome: 'Pessoa da Captura',
			telefone: `839${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
			...dados,
			clienteId: null,
		})
		.returning()
	return linha as typeof lead.$inferSelect
}

export async function criarEvento(dados: Partial<typeof eventoAuditoria.$inferInsert> & { acao: string }) {
	const [linha] = await db
		.insert(eventoAuditoria)
		.values({
			id: randomUUID(),
			autorTipo: 'SISTEMA',
			entidade: 'teste',
			entidadeId: randomUUID(),
			dados: {},
			...dados,
		})
		.returning()
	return linha as typeof eventoAuditoria.$inferSelect
}

/** `n` dias antes de `base`. */
export const diasAtras = (n: number, base = new Date()) => new Date(base.getTime() - n * 24 * 60 * 60 * 1000)

export async function criarVisita(
	dados: Partial<typeof visita.$inferInsert> & {
		interesseId: string
		clienteId: string
		unidadeId: string | null
		inicioEm: Date
	},
) {
	const [linha] = await db
		.insert(visita)
		.values({
			id: randomUUID(),
			fimEm: new Date(dados.inicioEm.getTime() + 60 * 60 * 1000),
			local: 'Stand de vendas',
			...dados,
		})
		.returning()
	return linha as typeof visita.$inferSelect
}

export async function criarSimulacao(
	dados: Partial<typeof simulacao.$inferInsert> & { processoId: string; registradaPor: string },
) {
	const [linha] = await db
		.insert(simulacao)
		.values({
			id: randomUUID(),
			valorUnidade: '342000.00',
			rendaConsiderada: '6400.00',
			entrada: '42000.00',
			subsidio: '18500.00',
			valorFinanciado: '260200.00',
			prazoMeses: 360,
			parcelaEstimada: '1847.00',
			...dados,
		})
		.returning()
	return linha as typeof simulacao.$inferSelect
}

export async function criarRetorno(
	dados: Partial<typeof retornoCaixa.$inferInsert> & { processoId: string; registradoPor: string },
) {
	const [linha] = await db
		.insert(retornoCaixa)
		.values({
			id: randomUUID(),
			tipo: 'INCONFORMIDADE',
			abrePendencia: true,
			descricao: 'não está em conformidade',
			recebidoEm: new Date(),
			...dados,
		})
		.returning()
	return linha as typeof retornoCaixa.$inferSelect
}

export async function criarDocumento(
	dados: Partial<typeof documento.$inferInsert> & {
		clienteId: string
		tipo: (typeof documento.$inferInsert)['tipo']
		situacao: (typeof documento.$inferInsert)['situacao']
	},
) {
	const [linha] = await db
		.insert(documento)
		.values({
			id: randomUUID(),
			origem: 'APP',
			nomeArquivo: 'arquivo.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			...dados,
		})
		.returning()
	return linha as typeof documento.$inferSelect
}

export async function criarHistoricoDeUnidade(
	dados: Partial<typeof unidadeHistorico.$inferInsert> & {
		unidadeId: string
		usuarioId: string
		de: (typeof unidadeHistorico.$inferInsert)['de']
		para: (typeof unidadeHistorico.$inferInsert)['para']
	},
) {
	const [linha] = await db.insert(unidadeHistorico).values(dados).returning()
	return linha as typeof unidadeHistorico.$inferSelect
}

export async function criarConvite(dados: Partial<typeof convite.$inferInsert> & { criadoPor: string }) {
	const n = proximo()
	const [linha] = await db
		.insert(convite)
		.values({
			id: randomUUID(),
			nome: `Convidado ${n}`,
			email: `convidado${n}@dwaprova.com.br`,
			papel: 'CORRETOR',
			tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '0'),
			expiraEm: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
			...dados,
		})
		.returning()
	return linha as typeof convite.$inferSelect
}

/** Um correspondente além do `CORRESPONDENTE_ID`, para provar recorte e comparar carga. */
export async function criarCorrespondente(dados: Partial<typeof usuario.$inferInsert> = {}) {
	const n = proximo()
	const id = await semearContaDeAcesso(dados.id ?? randomUUID())
	const [linha] = await db
		.insert(usuario)
		.values({
			nome: `Correspondente ${n}`,
			email: `correspondente${n}@dwaprova.com.br`,
			papel: 'CORRESPONDENTE',
			...dados,
			id,
		})
		.returning()
	return linha as typeof usuario.$inferSelect
}

/**
 * Cliente, unidade na "Reserva do Vale · T2", negociação e processo Caixa — a linha de que
 * toda tela do correspondente parte. `correspondenteId` null é a negociação sem dono.
 */
export async function criarProcessoCompleto(dados: {
	correspondenteId: string | null
	corretorId: string
	cliente?: string
	/** O `created_at` do cliente; sem ele, o do banco (agora). Um teste de relógio fixo o recua (task 99). */
	clienteCriadoEm?: Date
	/** O nome do empreendimento novo da unidade; cada chamada cria o seu. */
	empreendimento?: string
	processo?: Partial<typeof processoCaixa.$inferInsert>
	/** Mais campos da negociação; `createdAt` é do banco (agora), e um teste de relógio fixo o recua. */
	negociacao?: Partial<typeof negociacao.$inferInsert>
}) {
	const emp = await criarEmpreendimento({ nome: dados.empreendimento ?? 'Reserva do Vale' })
	const c = await criarCliente({
		corretorId: dados.corretorId,
		...(dados.cliente ? { nome: dados.cliente } : {}),
		...(dados.clienteCriadoEm ? { createdAt: dados.clienteCriadoEm } : {}),
	})
	const u = await criarUnidade(emp.id, { bloco: 'T2', numero: String(700 + proximo()) })
	const n = await criarNegociacao({
		clienteId: c.id,
		unidadeId: u.id,
		corretorId: dados.corretorId,
		correspondenteId: dados.correspondenteId,
		etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		...dados.negociacao,
	})
	const p = await criarProcesso({
		negociacaoId: n.id,
		abertoPor: dados.correspondenteId ?? dados.corretorId,
		...dados.processo,
	})
	return { c, u, n, p }
}

/** Um pedido do titular no estado que o teste pede. Os CHECKs de `pedido_titular` continuam valendo. */
/**
 * O financeiro de uma negociação conforme (task 68), na etapa que o teste pede, com o que cada etapa
 * registra preenchido (os `CHECK`s da 0053 exigem): a leitura da fila e dos painéis (task 69) lê daqui.
 */
export async function criarFinanceiro(dados: {
	negociacaoId: string
	processoId: string
	etapa?: (typeof financeiro.$inferInsert)['etapa']
	atualizadoEm?: Date
}) {
	const ordem = [
		'AGUARDANDO_PREFEITURA',
		'PREFEITURA_PAGOU',
		'NOTA_EMITIDA',
		'PAGAMENTO_EFETUADO',
		'ENCERRADO',
	]
	const etapa = dados.etapa ?? 'AGUARDANDO_PREFEITURA'
	const chegou = (a: string) => ordem.indexOf(etapa) >= ordem.indexOf(a)
	const atualizadoEm = dados.atualizadoEm ?? new Date()
	const [linha] = await db
		.insert(financeiro)
		.values({
			id: randomUUID(),
			negociacaoId: dados.negociacaoId,
			processoId: dados.processoId,
			etapa,
			prefeituraPagouEm: chegou('PREFEITURA_PAGOU') ? '2026-09-20' : null,
			notaNumero: chegou('NOTA_EMITIDA') ? 'NFS-e 457' : null,
			notaEmitidaEm: chegou('NOTA_EMITIDA') ? '2026-09-22' : null,
			notaValor: chegou('NOTA_EMITIDA') ? '4500.00' : null,
			pagamentoEm: chegou('PAGAMENTO_EFETUADO') ? '2026-09-25' : null,
			pagamentoValor: chegou('PAGAMENTO_EFETUADO') ? '4500.00' : null,
			pagamentoForma: chegou('PAGAMENTO_EFETUADO') ? 'PIX' : null,
			criadoEm: atualizadoEm,
			atualizadoEm,
			encerradoEm: chegou('ENCERRADO') ? atualizadoEm : null,
		})
		.returning()
	return linha as typeof financeiro.$inferSelect
}

export async function criarPedidoTitular(
	/** O titular: o cliente, ou o lead da captura (`leadId` com `clienteId: null`, task 75). */
	dados: Partial<typeof pedidoTitular.$inferInsert> & { clienteId: string | null; registradoPor: string },
) {
	const recebidoEm = dados.recebidoEm ?? new Date()
	const [linha] = await db
		.insert(pedidoTitular)
		.values({
			id: randomUUID(),
			tipo: 'COPIA',
			estado: 'RECEBIDO',
			canal: 'WHATSAPP',
			descricao: 'pedido de teste',
			venceEm: new Date(recebidoEm.getTime() + 15 * 24 * 60 * 60 * 1000),
			...dados,
			recebidoEm,
		})
		.returning()
	return linha as typeof pedidoTitular.$inferSelect
}

/** Uma etapa personalizada (task 67) direto na tabela, com a hora que o teste pedir. */
export async function criarAnotacao(
	dados: Partial<typeof anotacaoDaNegociacao.$inferInsert> & { negociacaoId: string; autorId: string },
) {
	const [linha] = await db
		.insert(anotacaoDaNegociacao)
		.values({ id: randomUUID(), texto: 'Anotação de teste', autorPapel: 'CORRETOR', ...dados })
		.returning()
	return linha as typeof anotacaoDaNegociacao.$inferSelect
}

/** A Meta já lida (task 130.6): uma campanha no ar, um anúncio dela e o gasto de um dia. */
export async function semearCampanha({ gasto }: { gasto: { dia: string; centavos: number } }) {
	await db
		.insert(campanhaDeAnuncio)
		.values({ id: '900001', nome: '[IA] FGTS na entrada', noAr: true, imagem: null })
	await db.insert(anuncioDaMeta).values({ id: '120001', campanhaId: '900001' })
	await db.insert(gastoDiario).values({ campanhaId: '900001', ...gasto })
	await db.insert(leituraDaMeta).values({ em: new Date(`${gasto.dia}T12:00:00-03:00`) })
}
