import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { INSTANCE_REGISTRY as CLIENTE } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { Unidade } from '@estoque/entities'
import { PreferenciaAndar } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCEIRO } from '@financeiro/registry'
import type { ProcessoCaixa } from '@financiamento/entities'
import { ResultadoAnaliseCredito } from '@financiamento/enums'
import { INSTANCE_REGISTRY as FINANCIAMENTO } from '@financiamento/registry'
import { IniciarFormulario, LiberarFormulario, RegistrarAssinadoRecebido } from '@financiamento/usecases'
import { INSTANCE_REGISTRY as FOLLOWUP } from '@followup/registry'
import { Interesse } from '@interesse/entities'
import { DrizzleInteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { empreendimento, unidade, usuario } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage } from '@shared/storage'
import { eq } from 'drizzle-orm'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	EMPREENDIMENTO_ID,
	OUTRO_CORRETOR,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
} from './semear'
import { TestBed, type TestMode } from './TestBed'

export const correspondente = {
	usuario: { id: OUTRO_CORRETOR, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
export const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
/** Hub sem admin: o Gerente vê, não opera (decisão 11). Fica para as leituras (ObterProcesso/ListarProcessos). */
export const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
/**
 * Uma simulação completa, como o correspondente salva depois de conferir a leitura do PDF. Valores
 * inventados: nada aqui vem do PDF real da reunião (spec da simulação por PDF, §11).
 */
export const valores = {
	valorAvaliacao: '185000.00',
	valorUnidade: '180000.00',
	valorFinanciado: '145000.00',
	entrada: '10000.00',
	subsidio: '30000.00',
	cotaMaximaPct: '80.00',
	comprometimentoRendaPct: '24.29',
	prazoMeses: 420,
	prazoMaximoMeses: 420,
	carenciaMeses: null,
	sistemaAmortizacao: 'PRICE / TR',
	seguradora: 'CAIXA SEGURADORA',
	tipoPagamento: 'Débito em conta',
	parcelaEstimada: '850.00',
	jurosNominais: 'TR + 4.0000% a.a.',
	jurosEfetivos: 'TR + 4.0742% a.a.',
	descontoJurosPct: '0.50',
	tipoPessoa: 'Física',
	tipoFinanciamento: 'Aquisição de imóvel novo',
	cidade: 'JOAO PESSOA - PB',
	itemProduto: 'NPMCMV - Imóvel Novo Individual',
	rendaConsiderada: '3500.00',
	prazoConstrucaoMeses: null,
	dataSimulacao: '2026-09-20',
	perguntas: {
		fgtsTresAnos: true,
		subsidioAnterior: false,
		relacionamentoCaixa: true,
		servidorPublico: false,
		creditoSalarioOuPrevidencia: false,
		maisDeUmComprador: true,
		loteAlienado: false,
	},
}

/**
 * A análise de crédito aprovada (task 65), direto na entidade: a simulação espera por ela. Quem testa
 * o fluxo pelos usecases chama o `RegistrarAnaliseDeCredito`.
 */
export function aprovarCredito(p: ProcessoCaixa, por: string = OUTRO_CORRETOR): void {
	p.registrarAnaliseDeCredito(ResultadoAnaliseCredito.APROVADO_30, null, por)
}

/** O PDF de uma simulação do processo, na chave que `IniciarPdfDaSimulacao` daria. */
export const pdfDoProcesso = (processoId: string, arquivoId: string = crypto.randomUUID()) => ({
	chave: `simulacao/${processoId}/${arquivoId}.pdf`,
	tipo: 'application/pdf' as const,
	tamanhoBytes: 48_213,
})
/** Bytes que passam pela conferência do arquivo (`%PDF-`); o conteúdo o leitor Mock não abre. */
export const PDF_MINIMO = new TextEncoder().encode('%PDF-1.7\n% simulação de teste\n')

/** O navegador enviou o PDF à URL assinada: o storage em memória guarda os bytes na chave. */
export function subirPdf(storage: MockDocumentoStorage, processoId: string): string {
	const { chave } = pdfDoProcesso(processoId)
	storage.enviados.set(chave, { bytes: PDF_MINIMO, contentType: 'application/pdf' })
	return chave
}

/**
 * O storage em memória em todos os modos: o teste de financiamento sobe o PDF da simulação sem
 * tocar no Supabase. O storage de verdade tem os testes dele em `shared/storage`.
 */
const STORAGE_EM_MEMORIA = {
	mock: [{ token: DocumentoStorage, instance: MockDocumentoStorage }],
	integration: [{ token: DocumentoStorage, instance: MockDocumentoStorage }],
	real: [{ token: DocumentoStorage, instance: MockDocumentoStorage }],
}

/** O corpo do "Salvar" da C04 num processo do `TestBed`, com o PDF já subido. */
export function simulacaoComPdf(bed: TestBed, processoId: string) {
	return { ...valores, pdf: subirPdf(bed.resolve<MockDocumentoStorage>(DocumentoStorage), processoId) }
}

/**
 * Os marcos 2 e 4 da task 03 pelos usecases, como o correspondente: a URL de envio do formulário, o
 * navegador sobe o PDF, a liberação com a chave e o assinado recebido. O envio à Caixa espera por eles.
 */
export async function assinarFormulario(bed: TestBed, processoId: string): Promise<void> {
	const { chave } = await bed
		.resolve<IniciarFormulario>(IniciarFormulario)
		.execute(
			{ id: processoId, contentType: 'application/pdf', tamanhoBytes: PDF_MINIMO.byteLength },
			correspondente,
		)
	bed.resolve<MockDocumentoStorage>(DocumentoStorage).enviados.set(chave, {
		bytes: PDF_MINIMO,
		contentType: 'application/pdf',
	})
	await bed.resolve<LiberarFormulario>(LiberarFormulario).execute({ id: processoId, chave }, correspondente)
	await bed
		.resolve<RegistrarAssinadoRecebido>(RegistrarAssinadoRecebido)
		.execute({ id: processoId }, correspondente)
}

/** Um documento da negociação que chegou (`AGUARDANDO_REVISAO`), anexado pelo corretor. */
export function documentoChegado(clienteId: string, negociacaoId: string, tipo: TipoDocumento): Documento {
	const d = Documento.criar({
		clienteId,
		negociacaoId,
		tipo,
		origem: OrigemDocumento.WHATSAPP,
		nomeArquivo: 'arquivo.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1000,
		anexadoPor: CORRETOR_ID,
		tentativa: 1,
	})
	d.confirmarEnvio()
	return d
}

/** O cliente com a renda formal declarada, que pede os contracheques na primeira leva e nada na segunda. */
export function comRendaFormal(clienteId: string): Cliente {
	return Cliente.restore({
		id: clienteId,
		cpf: '52998224725',
		nome: 'Ana Paula Santos',
		email: null,
		telefone: null,
		corretorId: CORRETOR_ID,
		renda: { tipo: TipoRenda.FORMAL, valorMensalCentavos: null },
	})
}

/** A primeira leva completa para qualquer renda: identidade, residência e os dois contracheques. */
export async function anexarPrimeiraLevaEm(
	documentos: DocumentoRepository,
	clienteId: string,
	negociacaoId: string,
): Promise<void> {
	for (const tipo of [
		TipoDocumento.RG_CPF,
		TipoDocumento.COMPROVANTE_RESIDENCIA,
		TipoDocumento.CONTRACHEQUE,
		TipoDocumento.CONTRACHEQUE,
	])
		await documentos.save(documentoChegado(clienteId, negociacaoId, tipo))
}

/**
 * O que a sinalização conferiu antes de o processo nascer, e o aceite confere de novo (task 45): a renda
 * declarada e a primeira leva dela anexada. Renda formal: o envio à Caixa segue passando sem a segunda leva.
 */
export async function anexarPrimeiraLeva(bed: TestBed, n: Negociacao): Promise<void> {
	await bed.resolve<ClienteRepository>(ClienteRepository).save(comRendaFormal(n.clienteId.value))
	await anexarPrimeiraLevaEm(
		bed.resolve<DocumentoRepository>(DocumentoRepository),
		n.clienteId.value,
		n.id.value,
	)
}

/**
 * `semUnidade` (task 93): a negociação aponta o empreendimento com a preferência de andar, sem unidade, e o
 * empreendimento leva `valorDoEmpreendimento` (o VGV da assinatura). A unidade semeada fica intocada.
 */
export async function prepararFinanciamento(
	mode: TestMode = 'integration',
	opcoes: { semUnidade?: boolean; valorDoEmpreendimento?: string | null } = {},
) {
	const bed = await TestBed.create(mode, {
		registries: [
			SHARED_REGISTRY,
			STORAGE_EM_MEMORIA,
			FINANCIAMENTO,
			FINANCEIRO,
			FOLLOWUP,
			NEGOCIACAO,
			ESTOQUE,
			// O envio à Caixa lê a renda do cliente e a segunda leva de documentos (task 03).
			CLIENTE,
			DOCUMENTO,
		],
		tables: TABELAS,
	})
	await bed.reset()
	const ns = bed.resolve<NegociacaoRepository>(NegociacaoRepository)
	const us = bed.resolve<UnidadeRepository>(UnidadeRepository)
	const unidadeId = crypto.randomUUID()
	const alvo = opcoes.semUnidade
		? { empreendimentoId: EMPREENDIMENTO_ID, preferenciaAndar: PreferenciaAndar.TERREO }
		: { unidadeId }
	const i = Interesse.criar({ ...alvo, clienteId: CLIENTE_ID, corretorId: CORRETOR_ID })
	if (mode !== 'mock') {
		await semearCorretores()
		await semearCliente()
		await semearUnidade(unidadeId)
		await db.update(usuario).set({ papel: Papel.CORRESPONDENTE }).where(eq(usuario.id, OUTRO_CORRETOR))
		if (opcoes.semUnidade) {
			await db
				.update(empreendimento)
				.set({ valor: opcoes.valorDoEmpreendimento ?? null })
				.where(eq(empreendimento.id, EMPREENDIMENTO_ID))
		} else {
			await db.update(unidade).set({ estado: 'EM_NEGOCIACAO' }).where(eq(unidade.id, unidadeId))
		}
		await new DrizzleInteresseRepository().save(i)
	} else {
		const u = Unidade.restore({
			id: unidadeId,
			empreendimentoId: EMPREENDIMENTO_ID,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
			estado: 'EM_NEGOCIACAO' as Unidade['estado'],
			motivoBloqueio: null,
		})
		await us.save(u)
	}
	const n = Negociacao.criar({
		...alvo,
		clienteId: CLIENTE_ID,
		corretorId: CORRETOR_ID,
		correspondenteId: OUTRO_CORRETOR,
		interesseId: i.id.value,
	})
	await ns.save(n)
	return { bed, n, ns, us }
}
