import type { StorageErrors } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'

/**
 * A falha ao guardar o documento da Didit (revisão do plano, J6, estreitado na revisão da #292). Três casos:
 *
 * - **A recusa do próprio arquivo** (o tamanho, que a G05 baixa no bucket, ou o tipo): tentar de novo dá o mesmo erro
 *   para sempre, e a decisão fecha como `DOCUMENTO_NAO_CONFIRMADO` (`arquivoRecusadoPeloStorage`).
 * - **A configuração da DW** (credencial 401/403, bucket inexistente, chave inválida): não é culpa do documento do
 *   cliente. A decisão fica `AGUARDANDO`, com alarme no log, e a sessão na Didit **não** é apagada: quando a
 *   configuração voltar, a consulta, o aviso ou a rotina aplicam a verificação boa (`falhaDeConfiguracao`).
 * - **O resto** (rede, 5xx, 408, 429, o 4xx que não se reconhece): passa sozinho, e a decisão fica `AGUARDANDO`.
 */

const DO_STORAGE: ReadonlySet<string> = new Set<StorageErrors>([
	'FALHA_NO_ARMAZENAMENTO',
	'CHAVE_INVALIDA',
	'ARQUIVO_NAO_ENCONTRADO',
	'BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO',
])

/** O storage responde 413/415 no status ou, às vezes, 400 com o status de verdade e o código no corpo. */
const STATUS_DO_ARQUIVO_RECUSADO: ReadonlySet<string> = new Set(['413', '415'])
const CODIGOS_DO_ARQUIVO_RECUSADO: ReadonlySet<string> = new Set([
	'EntityTooLarge',
	'InvalidMimeType',
	'PayloadTooLarge',
])
const STATUS_DE_CREDENCIAL: ReadonlySet<string> = new Set(['401', '403'])
const CODIGOS_DE_CONFIGURACAO: ReadonlySet<string> = new Set([
	'AccessDenied',
	'InvalidJWT',
	'NoSuchBucket',
	'InvalidKey',
])
/** O storage sem o objeto ou sem o bucket (o `enviar` não lê objeto: é o bucket), e a chave que nós montamos. */
const CONFIGURACAO: ReadonlySet<string> = new Set<StorageErrors>([
	'CHAVE_INVALIDA',
	'ARQUIVO_NAO_ENCONTRADO',
	'BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO',
])

type Detalhes = { status?: unknown; statusDoStorage?: unknown; codigoDoStorage?: unknown }
const detalhesDe = (erro: BaseError<string>) => (erro.details ?? {}) as Detalhes
const doStorage = (erro: unknown): erro is BaseError<string> =>
	erro instanceof BaseError && DO_STORAGE.has(erro.code)

export function arquivoRecusadoPeloStorage(erro: unknown): boolean {
	if (!doStorage(erro) || erro.code !== 'FALHA_NO_ARMAZENAMENTO') return false
	const d = detalhesDe(erro)
	return (
		STATUS_DO_ARQUIVO_RECUSADO.has(String(d.status)) ||
		STATUS_DO_ARQUIVO_RECUSADO.has(String(d.statusDoStorage)) ||
		CODIGOS_DO_ARQUIVO_RECUSADO.has(String(d.codigoDoStorage))
	)
}

export function falhaDeConfiguracao(erro: unknown): boolean {
	if (!doStorage(erro)) return false
	if (CONFIGURACAO.has(erro.code)) return true
	const d = detalhesDe(erro)
	return (
		STATUS_DE_CREDENCIAL.has(String(d.status)) ||
		STATUS_DE_CREDENCIAL.has(String(d.statusDoStorage)) ||
		CODIGOS_DE_CONFIGURACAO.has(String(d.codigoDoStorage))
	)
}

/** A falha que deixa a decisão `AGUARDANDO`: a Didit fora do ar, ou o storage por qualquer motivo que não o arquivo. */
export function falhaPassageira(erro: unknown): boolean {
	if (erro instanceof BaseError && erro.code === 'PROVA_DE_VIDA_INDISPONIVEL') return true
	return doStorage(erro) && !arquivoRecusadoPeloStorage(erro)
}

/** O código e o status, para o log: nunca o caminho nem a mensagem do storage. */
export function resumoDaFalha(erro: unknown): string {
	if (!(erro instanceof BaseError)) return erro instanceof Error ? erro.name : 'erro'
	const { status } = detalhesDe(erro)
	return status === undefined ? erro.code : `${erro.code}, status ${String(status)}`
}

/**
 * A linha do log da decisão que não entrou agora. A configuração do storage é alarme (ALERTA): a DW corrige, e até lá
 * toda verificação aprovada espera. Nunca o caminho, a URL ou a imagem: só o código e o status.
 */
export function logDaDecisaoQueNaoEntrou(erro: unknown): string {
	if (falhaDeConfiguracao(erro)) {
		return `[identidade] ALERTA: a configuração do storage recusou o documento da Didit (${resumoDaFalha(erro)}). A decisão fica AGUARDANDO e a sessão segue na Didit até corrigir.`
	}
	return `[identidade] a decisão da Didit não entrou agora (${resumoDaFalha(erro)}); a próxima consulta, o aviso ou a rotina tentam de novo.`
}
