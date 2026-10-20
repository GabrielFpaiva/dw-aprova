import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * O texto do erro do que o corretor declara na B09: a renda (`PUT /clientes/:id/renda`, task 101, A9) e o
 * estado civil (`PUT /clientes/:id/estado-civil`, task 105). O 404 é o cliente que saiu da carteira do
 * corretor: a segunda tentativa falha igual.
 */
function mensagemDoDeclarado(erro: unknown, generica: string): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo === 'CLIENTE_NAO_ENCONTRADO')
		return 'Este cliente não está mais na sua carteira. Atualize a página.'
	return generica
}

export function mensagemDaRenda(erro: unknown): string {
	return mensagemDoDeclarado(erro, 'Não foi possível salvar a renda. Tente de novo.')
}

export function mensagemDoEstadoCivil(erro: unknown): string {
	return mensagemDoDeclarado(erro, 'Não foi possível salvar o estado civil. Tente de novo.')
}
