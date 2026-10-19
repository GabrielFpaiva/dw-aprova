import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * O texto do erro do "Declarar renda" da B09 (`PUT /clientes/:id/renda`, task 101, A9). O 404 é o
 * cliente que saiu da carteira do corretor: a segunda tentativa falha igual.
 */
export function mensagemDaRenda(erro: unknown): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo === 'CLIENTE_NAO_ENCONTRADO')
		return 'Este cliente não está mais na sua carteira. Atualize a página.'
	return 'Não foi possível salvar a renda. Tente de novo.'
}
