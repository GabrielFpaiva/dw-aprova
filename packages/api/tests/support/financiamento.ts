import { Cliente } from '@cliente/entities'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { INSTANCE_REGISTRY as CLIENTE } from '@cliente/registry'
import { ClienteRepository, MockClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO } from '@documento/registry'
import { DocumentoRepository, MockDocumentoRepository } from '@documento/repositories'
import { INSTANCE_REGISTRY as EQUIPE } from '@equipe/registry'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { Unidade } from '@estoque/entities'
import { PreferenciaAndar } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE } from '@estoque/registry'
import { MockUnidadeRepository, UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCEIRO } from '@financeiro/registry'
import type { ProcessoCaixa } from '@financiamento/entities'
import { ResultadoAnaliseCredito } from '@financiamento/enums'
import { INSTANCE_REGISTRY as FINANCIAMENTO } from '@financiamento/registry'
import type { ProcessoCaixaRepository } from '@financiamento/repositories'
import {
	AbrirProcessoCaixa,
	IniciarFormulario,
	LiberarFormulario,
	RegistrarAssinadoRecebido,
} from '@financiamento/usecases'
import { INSTANCE_REGISTRY as FOLLOWUP } from '@followup/registry'
import { Interesse } from '@interesse/entities'
import { DrizzleInteresseRepository } from '@interesse/repositories'
import { INSTANCE_REGISTRY as JORNADA } from '@jornada/registry'
import { MockJornadaRepository } from '@jornada/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { empreendimento, unidade, usuario } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage } from '@shared/storage'
import type { InstanceRegistry } from '@shared/types/Registry'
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

/**
 * O `AbrirProcessoCaixa` montado à mão, como os testes do financiamento o fazem, com a unidade em Mock. A reavaliação
 * da pré-análise (task 106.5) recebe repositórios Mock vazios: estes testes não têm pré-análise, e ela não nasce aqui.
 */
export const abrirProcessoCom = (ps: ProcessoCaixaRepository, ns: NegociacaoRepository) =>
	new AbrirProcessoCaixa(
		ps,
		ns,
		new AvancarEtapa(ns, new MockUnidadeRepository()),
		new MockDocumentoRepository(),
		new MockJornadaRepository(),
		new MockPreAnaliseRepository(),
		new MockUsuarioRepository(),
		new MockProcessosDoCorrespondente(),
	)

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

/** O documento que o correspondente aprovou (task 105): é o que destrava a análise, o aceite e o envio. */
export function documentoAprovado(clienteId: string, negociacaoId: string, tipo: TipoDocumento): Documento {
	const d = documentoChegado(clienteId, negociacaoId, tipo)
	d.aprovar(OUTRO_CORRETOR)
	return d
}

/**
 * O cliente com a renda formal e o estado civil declarados: a primeira leva pede os contracheques, e a
 * segunda, a certidão de nascimento e o FGTS (task 105).
 */
export function comRendaFormal(clienteId: string): Cliente {
	return Cliente.restore({
		id: clienteId,
		cpf: '52998224725',
		nome: 'Ana Paula Santos',
		email: null,
		telefone: null,
		corretorId: CORRETOR_ID,
		renda: { tipo: TipoRenda.FORMAL, valorMensalCentavos: null },
		estadoCivil: EstadoCivil.SOLTEIRO,
	})
}

const documentosDe = (
	tipos: readonly TipoDocumento[],
	clienteId: string,
	negociacaoId: string,
	aprovada: boolean,
) => tipos.map(tipo => (aprovada ? documentoAprovado : documentoChegado)(clienteId, negociacaoId, tipo))

/**
 * A primeira leva completa para qualquer renda: identidade, residência, os dois contracheques e o extrato.
 * Aprovada por padrão, como o correspondente a deixa antes da análise de crédito (task 105).
 */
export async function anexarPrimeiraLevaEm(
	documentos: DocumentoRepository,
	clienteId: string,
	negociacaoId: string,
	{ aprovada = true }: { aprovada?: boolean } = {},
): Promise<void> {
	const tipos = [
		TipoDocumento.RG_CPF,
		TipoDocumento.COMPROVANTE_RESIDENCIA,
		TipoDocumento.CONTRACHEQUE,
		TipoDocumento.CONTRACHEQUE,
		TipoDocumento.EXTRATO_BANCARIO,
	]
	for (const d of documentosDe(tipos, clienteId, negociacaoId, aprovada)) await documentos.save(d)
}

/** A segunda leva completa para qualquer perfil: as duas certidões e o FGTS. Aprovada por padrão (task 105). */
export async function anexarSegundaLevaEm(
	documentos: DocumentoRepository,
	clienteId: string,
	negociacaoId: string,
	{ aprovada = true }: { aprovada?: boolean } = {},
): Promise<void> {
	const tipos = [TipoDocumento.CERTIDAO_NASCIMENTO, TipoDocumento.CERTIDAO_ESTADO_CIVIL, TipoDocumento.FGTS]
	for (const d of documentosDe(tipos, clienteId, negociacaoId, aprovada)) await documentos.save(d)
}

/**
 * O que a sinalização conferiu antes de o processo nascer, e a análise e o aceite conferem aprovado (tasks
 * 45 e 105): a renda e o estado civil declarados e a primeira leva anexada e aprovada.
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
 * Os repositórios de cliente e documento de quem já passou pelas levas (task 105): renda formal, solteiro e
 * as duas levas aprovadas. Para o teste que passa pela análise, pelo aceite ou pelo envio sem olhar documento.
 */
export async function comAsLevasAprovadas(
	n: Negociacao,
): Promise<[MockClienteRepository, MockDocumentoRepository]> {
	const clientes = new MockClienteRepository()
	const documentos = new MockDocumentoRepository()
	await clientes.save(comRendaFormal(n.clienteId.value))
	await anexarPrimeiraLevaEm(documentos, n.clienteId.value, n.id.value)
	await anexarSegundaLevaEm(documentos, n.clienteId.value, n.id.value)
	return [clientes, documentos]
}

/** As duas levas aprovadas: o que o envio ao banco confere (task 105). */
export async function anexarAsDuasLevas(bed: TestBed, n: Negociacao): Promise<void> {
	await anexarPrimeiraLeva(bed, n)
	await anexarSegundaLevaEm(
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
	opcoes: {
		semUnidade?: boolean
		valorDoEmpreendimento?: string | null
		/** Registries a mais (o forçar da gerente, 21/12, pede o lead e a condução). */
		registries?: InstanceRegistry[]
	} = {},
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
			// A abertura do processo reavalia a pré-análise do cliente (task 106.5): lê a jornada e a equipe.
			JORNADA,
			EQUIPE,
			...(opcoes.registries ?? []),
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
