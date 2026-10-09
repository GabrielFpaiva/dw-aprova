import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * Os erros da C03 (aprovar, devolver e baixar), que tinham `catch {}` com um texto só (task 48): o 403
 * dizia "pode já ter sido revisado. Recarregue", e a pessoa recarregava para cair no mesmo 403.
 */
export function mensagemDaDecisao(erro: unknown): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo === 'TRANSICAO_DE_DOCUMENTO_INVALIDA')
		return 'Não foi possível registrar a decisão: o documento pode já ter sido revisado. Recarregue.'
	if (erro instanceof ErroDaApi && erro.codigo === 'MOTIVO_DE_DEVOLUCAO_OBRIGATORIO')
		return 'Escreva o motivo da devolução.'
	return 'Não foi possível registrar a decisão. Tente de novo.'
}

export function mensagemDoDownload(erro: unknown): string {
	return textoGeralDaAcao(erro) ?? 'Não foi possível baixar o arquivo. Tente de novo.'
}
