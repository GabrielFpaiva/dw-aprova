import type { EstadoCivil, TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { type ItemDoChecklist, montarChecklist } from './Checklist'
import { exigencias } from './Exigencias'

/** O que o cliente lê de cada vaga no app (task 31). Sem revisor, sem motivo, sem quem anexou. */
export enum SituacaoDoDocumentoNoApp {
	FALTA = 'FALTA',
	EM_REVISAO = 'EM_REVISAO',
	APROVADO = 'APROVADO',
	DEVOLVIDO = 'DEVOLVIDO',
}

export interface ItemDoApp {
	tipo: TipoDocumento
	situacao: SituacaoDoDocumentoNoApp
	/** Nulo quando falta: o envio começado e não confirmado também falta (o cliente tenta de novo). */
	documentoId: string | null
	/**
	 * Se o cliente manda este tipo pelo app. Falso no RG (ruling I8 do pipeline da 31): a identidade foi
	 * conferida pelo rosto contra aquele documento, e trocá-lo pelo app, sem nova verificação, abriria a troca
	 * depois do rosto. O devolvido aparece, e quem anexa é o corretor.
	 */
	enviaPeloApp: boolean
}

/** Os tipos que o app mostra e não envia: voltam pelo corretor (ruling I8). */
const SO_PELO_CORRETOR: ReadonlySet<TipoDocumento> = new Set([TipoDocumento.RG_CPF])

const SITUACAO: Partial<Record<SituacaoDocumento, SituacaoDoDocumentoNoApp>> = {
	[SituacaoDocumento.AGUARDANDO_REVISAO]: SituacaoDoDocumentoNoApp.EM_REVISAO,
	[SituacaoDocumento.APROVADO]: SituacaoDoDocumentoNoApp.APROVADO,
	[SituacaoDocumento.DEVOLVIDO]: SituacaoDoDocumentoNoApp.DEVOLVIDO,
}

interface DadosDaLista {
	renda: TipoRenda | null
	/** Decide a certidão da segunda leva (task 105); nulo, a leva sai sem certidão. */
	estadoCivil: EstadoCivil | null
	/** Os documentos do cliente, do mais recente para o mais antigo (`findDoCliente`). */
	documentos: readonly Documento[]
	negociacaoId: string
	/** As devoluções em aberto (`abertasDoCliente`). */
	abertas: ReadonlySet<string>
}

const doAppNaNegociacao = (d: Documento, negociacaoId: string) =>
	d.origem === OrigemDocumento.APP && d.negociacaoId?.value === negociacaoId

/**
 * As vagas que o app vê, com o documento que ocupa cada uma (spec da 31, "Decididas nesta spec"): as da segunda leva
 * e, da primeira, só a devolução em aberto e o que o próprio app mandou nesta negociação. As vagas vazias da primeira
 * leva ficam com a entrada (29) e com o corretor. Monta pela mesma regra da B09 (`montarChecklist`), então a vaga que
 * o Hub vê preenchida o app também vê.
 */
function vagasDoApp(dados: DadosDaLista): ItemDoChecklist<Documento>[] {
	const { renda, estadoCivil, documentos, negociacaoId, abertas } = dados
	const vagas = (leva: 'PRIMEIRA' | 'SEGUNDA') =>
		montarChecklist(exigencias(leva, { renda, estadoCivil }), documentos, negociacaoId, abertas)
	const primeira = vagas('PRIMEIRA').filter(
		v =>
			v.documento &&
			(v.documento.situacao === SituacaoDocumento.DEVOLVIDO || doAppNaNegociacao(v.documento, negociacaoId)),
	)
	return [...primeira, ...vagas('SEGUNDA')]
}

function paraOApp(vaga: ItemDoChecklist<Documento>): ItemDoApp {
	const situacao = (vaga.documento && SITUACAO[vaga.documento.situacao]) ?? SituacaoDoDocumentoNoApp.FALTA
	return {
		tipo: vaga.tipo,
		situacao,
		documentoId:
			vaga.documento && situacao !== SituacaoDoDocumentoNoApp.FALTA ? vaga.documento.id.value : null,
		enviaPeloApp: !SO_PELO_CORRETOR.has(vaga.tipo),
	}
}

/** A lista de Meus documentos: uma linha por vaga que o app vê. */
export function documentosNoApp(dados: DadosDaLista): ItemDoApp[] {
	return vagasDoApp(dados).map(paraOApp)
}

/**
 * A consulta da pré-aprovação (task 119, D-5): para o cliente que nunca teve negociação, o que ele mandou pelo app na
 * primeira leva (sem negociação, origem APP), por vaga da mesma régua do `primeiraLevaDoApp` (`exigencias('PRIMEIRA')`
 * montada por `montarChecklist`, então o contracheque tem duas vagas). Só `AGUARDANDO_REVISAO`, `APROVADO` e
 * `DEVOLVIDO`, filtrados antes da escolha: o `ENVIANDO` mais novo não esconde o `APROVADO` anterior. A vaga em `FALTA`
 * não aparece. Cada vaga fica com o mais recente, e o empate de instante se desfaz pelo maior id. Só leitura: o app
 * não envia daqui (`enviaPeloApp: false`).
 */
export function documentosDaConsulta(
	documentos: readonly Documento[],
	renda: TipoRenda | null,
	/** As devoluções em aberto (`abertasDoCliente`): o devolvido que um reenvio fechou não aparece. */
	abertas: ReadonlySet<string>,
): ItemDoApp[] {
	const doApp = documentos
		.filter(
			d =>
				d.negociacaoId === null &&
				d.origem === OrigemDocumento.APP &&
				d.situacao in SITUACAO &&
				(d.situacao !== SituacaoDocumento.DEVOLVIDO || abertas.has(d.id.value)),
		)
		.sort((a, b) => b.enviadoEm.getTime() - a.enviadoEm.getTime() || (a.id.value < b.id.value ? 1 : -1))
	return montarChecklist(exigencias('PRIMEIRA', { renda, estadoCivil: null }), doApp, null, abertas)
		.filter(vaga => vaga.documento)
		.map(vaga => ({ ...paraOApp(vaga), enviaPeloApp: false }))
}

/** O que o cliente ainda deve: o que falta e o devolvido. Se é ele quem manda, diz o `enviaPeloApp`. */
export const pendente = (item: ItemDoApp): boolean =>
	item.situacao === SituacaoDoDocumentoNoApp.FALTA || item.situacao === SituacaoDoDocumentoNoApp.DEVOLVIDO

export interface ArquivoDoEnvio {
	nomeArquivo: string
	contentType: string
	tamanhoBytes: number
}

export type PlanoDoEnvio =
	/** O mesmo arquivo do envio do app em curso: devolve a mesma intenção. */
	| { acao: 'RETOMAR'; documento: Documento }
	/** Nasce um documento novo, depois de abandonar os envios do app listados (no máximo um). */
	| { acao: 'CRIAR'; abandonar: Documento[] }
	| { recusa: 'TIPO_NAO_EXIGIDO' | 'ENVIO_PELO_CORRETOR' | 'DOCUMENTO_JA_ANEXADO' }

const mesmoArquivo = (d: Documento, a: ArquivoDoEnvio) =>
	d.nomeArquivo === a.nomeArquivo && d.contentType === a.contentType && d.tamanhoBytes === a.tamanhoBytes

const emEnvioPeloApp = (d: Documento | null, negociacaoId: string): d is Documento =>
	d !== null && d.situacao === SituacaoDocumento.ENVIANDO && doAppNaNegociacao(d, negociacaoId)

/**
 * O que o envio do app faz com o tipo pedido, sobre as vagas que a lista mostra (as mesmas de `documentosNoApp`). Quem
 * chama trava a negociação antes de ler os documentos, para dois envios não decidirem sobre a mesma foto.
 *
 * Conta por vaga, e não por tipo (I1 da revisão do plano): o contracheque tem duas. O segundo arquivo ocupa a outra
 * vaga em vez de abandonar o primeiro, e só com as vagas todas em envio pelo app um arquivo novo abandona o mais
 * antigo (o mesmo "só o necessário" do `contrachequeParaRetomar` do Hub). O envio que o corretor começou não é do app
 * abandonar (plano R7): com as vagas cheias por ele, `DOCUMENTO_JA_ANEXADO`.
 */
export function planoDoEnvio(
	dados: DadosDaLista & { tipo: TipoDocumento; arquivo: ArquivoDoEnvio },
): PlanoDoEnvio {
	const { tipo, arquivo, negociacaoId } = dados
	const vagas = vagasDoApp(dados).filter(v => v.tipo === tipo)
	const pendentes = vagas.filter(v => pendente(paraOApp(v)))
	if (pendentes.length === 0) return { recusa: 'TIPO_NAO_EXIGIDO' }
	if (SO_PELO_CORRETOR.has(tipo)) return { recusa: 'ENVIO_PELO_CORRETOR' }

	const doApp = dados.documentos.filter(d => d.tipo === tipo && emEnvioPeloApp(d, negociacaoId))
	const retomada = doApp.find(d => mesmoArquivo(d, arquivo))
	if (retomada) return { acao: 'RETOMAR', documento: retomada }

	const livres = vagas.filter(v => !v.documento || v.documento.situacao === SituacaoDocumento.DEVOLVIDO)
	if (livres.length > 0) return { acao: 'CRIAR', abandonar: [] }

	// O repositório lista do mais novo para o mais antigo; o `reverse` desempata o mesmo instante.
	const [maisAntigo] = vagas
		.flatMap(v => (emEnvioPeloApp(v.documento, negociacaoId) ? [v.documento] : []))
		.reverse()
		.sort((a, b) => a.enviadoEm.getTime() - b.enviadoEm.getTime())
	if (maisAntigo) return { acao: 'CRIAR', abandonar: [maisAntigo] }
	return { recusa: 'DOCUMENTO_JA_ANEXADO' }
}
