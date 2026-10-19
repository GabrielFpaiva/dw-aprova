import type { StorageErrors } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'

const DO_STORAGE: ReadonlySet<string> = new Set<StorageErrors>([
	'FALHA_NO_ARMAZENAMENTO',
	'CHAVE_INVALIDA',
	'ARQUIVO_NAO_ENCONTRADO',
	'BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO',
])

/** 408 e 429 são "tente depois"; o resto dos 4xx é o storage dizendo não a este arquivo. */
const statusPassageiro = (status: unknown) =>
	typeof status !== 'number' || status >= 500 || status === 408 || status === 429

/**
 * A falha que passa sozinha (revisão do plano, J6): a Didit fora do ar, ou o storage sem resposta, com 5xx, 408 ou
 * 429. A decisão fica `AGUARDANDO`, e a próxima consulta, o próximo aviso ou a rotina tentam de novo.
 */
export function falhaPassageira(erro: unknown): boolean {
	if (!(erro instanceof BaseError)) return false
	if (erro.code === 'PROVA_DE_VIDA_INDISPONIVEL') return true
	return (
		erro.code === 'FALHA_NO_ARMAZENAMENTO' &&
		statusPassageiro((erro.details as { status?: unknown } | undefined)?.status)
	)
}

/**
 * O storage recusou o arquivo por um motivo que não passa sozinho (J6): o `file_size_limit` do bucket, que a G05
 * baixa, o tipo, a chave, o bucket que não existe (o storage responde 404 a `enviar` sem bucket). Tentar de novo dá
 * o mesmo erro para sempre: a decisão vira `DOCUMENTO_NAO_CONFIRMADO`.
 */
export function falhaPermanenteDoStorage(erro: unknown): boolean {
	return erro instanceof BaseError && DO_STORAGE.has(erro.code) && !falhaPassageira(erro)
}
