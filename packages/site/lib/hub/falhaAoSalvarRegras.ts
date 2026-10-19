import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * Os códigos do limite de arquivo que não chegou a um bucket do storage (`PUT /regras-operacionais`,
 * 503). Não é a pessoa nem a rede: repetir falha igual até o bucket existir (task 74).
 */
const BUCKET_FALTANDO = new Set(['BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO', 'BUCKET_DE_FOTOS_NAO_ENCONTRADO'])

/** A frase da G05 quando o Salvar falha por outro motivo que não o conflito com outra pessoa. */
export function mensagemDaFalhaAoSalvarRegras(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo !== null && BUCKET_FALTANDO.has(erro.codigo))
		return 'O armazenamento de arquivos não está pronto para este limite. Nada foi alterado — avise o suporte técnico.'
	if (erro instanceof ErroDaApi && erro.codigo === 'REGRAS_SEM_MUDANCA')
		return 'Nada mudou em relação ao que já está salvo.'
	if (erro instanceof ErroDaApi && erro.codigo === 'REGRA_FORA_DO_INTERVALO')
		return 'Um dos valores está fora do intervalo aceito. Recarregue a página para ver os limites atuais e confira os campos.'
	return 'Não deu para salvar agora. Nada foi alterado — tente de novo.'
}
