import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * O texto que a C06 mostra quando o `PATCH /equipe/:id/disponibilidade` falha. O `mensagemAoSalvar` é
 * compartilhado com Alertas (G04), que não tem esse código: a C06 ganha o mapa próprio.
 */
export function mensagemDaDisponibilidade(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo === 'DISPONIBILIDADE_NAO_SE_APLICA')
		return 'Você não é mais correspondente, e a disponibilidade só vale para correspondentes. Recarregue a página.'
	return 'Não foi possível salvar. Tente de novo.'
}
