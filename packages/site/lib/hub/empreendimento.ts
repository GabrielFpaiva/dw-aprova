import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

const ERRO: Record<string, string> = {
	ENTRADA_INVALIDA: 'A API recusou algum campo. Confira os dados e tente de novo.',
	EMPREENDIMENTO_NAO_ENCONTRADO: 'Esse empreendimento não existe mais. Volte para Imóveis.',
}

/**
 * O erro ao salvar o empreendimento (novo e editar). Task 101, A22: o mapa vivia no componente sem o
 * texto geral, e o "tente de novo" de um 500 depois do commit criava o empreendimento em dobro.
 */
export function mensagemAoSalvarEmpreendimento(erro: unknown): string {
	const codigo = erro instanceof ErroDaApi ? erro.codigo : null
	return (
		textoGeralDaAcao(erro) ??
		((codigo && ERRO[codigo]) || 'Não deu para salvar agora. Nada foi salvo — tente de novo.')
	)
}
