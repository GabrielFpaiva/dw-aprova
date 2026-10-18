import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * Os erros da C03 (aprovar, devolver e baixar), que tinham `catch {}` com um texto só (task 48): o 403
 * dizia "pode já ter sido revisado. Recarregue", e a pessoa recarregava para cair no mesmo 403.
 */
/**
 * O processo passou a outro correspondente com a C03 aberta: a API responde 404 (`carregarNoAlcance`),
 * e tentar de novo repete o 404. Recarregar leva à tela de não encontrado.
 */
const FORA_DO_ALCANCE = 'Este documento não está mais com você. Recarregue a página.'

const foraDoAlcance = (erro: unknown) =>
	erro instanceof ErroDaApi && erro.codigo === 'DOCUMENTO_NAO_ENCONTRADO'

export function mensagemDaDecisao(erro: unknown): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (foraDoAlcance(erro)) return FORA_DO_ALCANCE
	if (erro instanceof ErroDaApi && erro.codigo === 'TRANSICAO_DE_DOCUMENTO_INVALIDA')
		return 'Não foi possível registrar a decisão: o documento pode já ter sido revisado. Recarregue.'
	if (erro instanceof ErroDaApi && erro.codigo === 'MOTIVO_DE_DEVOLUCAO_OBRIGATORIO')
		return 'Escreva o motivo da devolução.'
	return 'Não foi possível registrar a decisão. Tente de novo.'
}

/** Task 101, A15 e A27: o arquivo sumiu do storage, e a finalidade "Outro" pede a descrição. */
const DOWNLOAD_POR_CODIGO: Record<string, string> = {
	ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO:
		'O arquivo deste documento não está mais no armazenamento. Peça ao corretor para anexar de novo.',
	FINALIDADE_EXIGE_DESCRICAO: 'Descreva o motivo do download: a opção Outro motivo pede a descrição.',
}

export function mensagemDoDownload(erro: unknown): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (foraDoAlcance(erro)) return FORA_DO_ALCANCE
	const proprio = erro instanceof ErroDaApi && erro.codigo ? DOWNLOAD_POR_CODIGO[erro.codigo] : undefined
	return proprio ?? 'Não foi possível baixar o arquivo. Tente de novo.'
}
