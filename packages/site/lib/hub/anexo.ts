import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * O modal de anexo da B09 (spec `2026-09-28-b09-anexar-em-modal-design.md`): que tipos aceitam anexo
 * agora, por que o "Anexar documento" da navbar desliga, e o texto do aviso de sucesso.
 */

/** O mínimo de uma linha do checklist que decide se ela aceita anexo. */
export interface LinhaParaAnexo {
	tipo: string
	nome: string
	/** A ação da linha: "Anexar" é o que aceita anexo (pendente, corrigir, envio não concluído). */
	acao?: string
}

/**
 * Os tipos que aceitam anexo agora, na ordem da lista, para escolher no modal aberto pela navbar. Um
 * tipo aparece uma vez só, mesmo quando a leva pede dois (dois contracheques): o anexo é por tipo.
 */
export function tiposParaAnexar(linhas: readonly LinhaParaAnexo[]): { valor: string; rotulo: string }[] {
	const vistos = new Set<string>()
	return linhas
		.filter(l => l.acao === 'Anexar' && !vistos.has(l.tipo) && vistos.add(l.tipo))
		.map(l => ({ valor: l.tipo, rotulo: l.nome }))
}

export const SEM_NEGOCIACAO_PARA_ANEXAR = 'Sem negociação ativa, não há onde anexar.'
export const NADA_A_ANEXAR = 'Todos os documentos já foram enviados'

/**
 * Por que o "Anexar documento" da navbar desliga: sem negociação ativa, o anexo não tem onde
 * pendurar; sem tipo que aceite anexo, o modal abriria sem o que escolher. `undefined` = liga.
 */
export function dicaDoAnexar(negociacaoAtiva: boolean, tipos: readonly unknown[]): string | undefined {
	if (!negociacaoAtiva) return SEM_NEGOCIACAO_PARA_ANEXAR
	if (tipos.length === 0) return NADA_A_ANEXAR
	return undefined
}

/**
 * Quem o anexo avisa (`documentoParaRevisar` e `responsavelOuGerentes`, na API): o correspondente
 * ativo; com ele inativo, os Gerentes além de quem anexa (task 48), ou ninguém (`NINGUEM`); nulo
 * antes da sinalização.
 */
export type AvisoDoAnexo = 'CORRESPONDENTE' | 'GERENTE' | 'NINGUEM' | null

/** A API de antes da task 48 só manda `correspondenteNaNegociacao`. */
export function avisoDaLeitura(l: {
	correspondenteNaNegociacao: boolean
	avisoDoAnexo?: AvisoDoAnexo
}): AvisoDoAnexo {
	if (l.avisoDoAnexo !== undefined) return l.avisoDoAnexo
	return l.correspondenteNaNegociacao ? 'CORRESPONDENTE' : null
}

/** O aviso depois de anexar: sem correspondente, dizer que avisou seria mentira. */
export function textoDoAviso(nome: string, aviso: AvisoDoAnexo): string {
	if (aviso === 'CORRESPONDENTE') return `${nome} anexado. O correspondente foi avisado.`
	if (aviso === 'GERENTE') return `${nome} anexado. O correspondente está inativo, e o Gerente foi avisado.`
	return `${nome} anexado.`
}

/** A nota do modal de anexo, com a mesma condição de `textoDoAviso`. */
export function notaDoAnexo(aviso: AvisoDoAnexo): string {
	if (aviso === 'CORRESPONDENTE') return 'O correspondente é avisado assim que você anexar.'
	if (aviso === 'GERENTE')
		return 'O correspondente deste cliente está inativo. O Gerente é avisado assim que você anexar.'
	if (aviso === 'NINGUEM') return 'O correspondente deste cliente está inativo, e o anexo não avisa ninguém.'
	return 'O correspondente vê o documento quando for atribuído a este cliente.'
}

/**
 * Os três passos do anexo: `IniciarAnexo` devolve a URL assinada, o navegador sobe o arquivo direto
 * ao storage, e só então `ConfirmarAnexo` abre o documento para revisão.
 *
 * O upload que deu certo com o `/confirmar` falho não se recuperava (anexo B, item 26): na nova
 * tentativa, o `IniciarAnexo` retoma o mesmo documento, mas a URL assinada não sobrescreve o objeto
 * e o PUT falha. Por isso o PUT recusado não é o fim: confirma assim mesmo, e quem decide é a API,
 * que olha o storage (`DOCUMENTO_NAO_ENVIADO` quando não há nada lá).
 */
export async function enviarAnexo(passos: {
	iniciar: () => Promise<{ documentoId: string; uploadUrl: string }>
	/** Recusa ou falha de rede é `false`, não exceção: quem decide se o arquivo chegou é o `confirmar`. */
	subir: (uploadUrl: string) => Promise<boolean>
	confirmar: (documentoId: string) => Promise<void>
}): Promise<void> {
	const { documentoId, uploadUrl } = await passos.iniciar()
	await passos.subir(uploadUrl)
	await passos.confirmar(documentoId)
}

const MENSAGEM_DO_ANEXO: Record<string, string> = {
	DOCUMENTO_JA_ANEXADO: 'Esse documento já foi anexado. Atualize a página para ver a lista como está.',
	TIPO_NAO_EXIGIDO: 'Esse tipo de documento não é pedido para este cliente.',
	ARQUIVO_DO_DOCUMENTO_INVALIDO: 'O arquivo não foi aceito. Envie um PDF, JPG ou PNG.',
	DOCUMENTO_NAO_ENCONTRADO: 'A negociação deste cliente não aceita mais anexos. Atualize a página.',
	DOCUMENTO_NAO_ENVIADO: 'O arquivo não chegou ao servidor. Confira a conexão e tente de novo.',
}

/**
 * O texto do erro do anexo, por código: antes todo erro virava "Tente de novo", inclusive os que
 * tentar de novo não resolve. O limite de tamanho (`ARQUIVO_ACIMA_DO_LIMITE`) a tela trata à parte,
 * porque relê o limite novo.
 */
export function mensagemDoAnexo(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi) {
		const texto = erro.codigo ? MENSAGEM_DO_ANEXO[erro.codigo] : undefined
		if (texto) return texto
	}
	return 'Não foi possível anexar agora. Tente de novo.'
}

/** Os formatos que o `IniciarAnexo` aceita (`CONTENT_TYPES_DOCUMENTO`, na API). */
const FORMATOS_ACEITOS: ReadonlySet<string> = new Set([
	'application/pdf',
	'image/png',
	'image/jpeg',
	'image/jpg',
])

/**
 * O que a tela recusa antes de ir à API: formato e limite da G05. O arraste passa por cima do `accept`
 * do campo, e o formato errado voltava como `ENTRADA_INVALIDA` com "Tente de novo" (review da varredura
 * do corretor).
 */
export function erroDoArquivo(arquivo: { type: string; size: number }, limiteMb: number): string | undefined {
	if (!FORMATOS_ACEITOS.has(arquivo.type)) return MENSAGEM_DO_ANEXO.ARQUIVO_DO_DOCUMENTO_INVALIDO
	if (arquivo.size > limiteMb * 1024 * 1024) return `O arquivo passa do limite de ${limiteMb} MB.`
	return undefined
}
