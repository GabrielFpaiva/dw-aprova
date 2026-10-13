import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/** O retorno do "Pedir acesso ao Gerente" (anexo B, item 32): antes, o clique não dizia nada. */
export const AVISO_DO_PEDIDO_DE_ACESSO = 'Pedido de acesso enviado ao Gerente.'

const MENSAGEM: Record<string, string> = {
	/** Um pedido pendente por negociação (`AbrirSolicitacao`): o segundo clique caía no genérico. */
	SOLICITACAO_PENDENTE_EXISTE: 'Você já pediu acesso a esta negociação. O pedido está com o Gerente.',
	NEGOCIACAO_NAO_ENCERRADA: 'O seu acesso a este documento ainda está valendo. Atualize a página.',
	NEGOCIACAO_NAO_ENCONTRADA: 'A negociação deste documento não está mais com você.',
}

/** O texto do erro do pedido de acesso da B09, por código. Quem aprova o pedido não muda aqui. */
export function mensagemDoPedidoDeAcesso(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi) {
		const texto = erro.codigo ? MENSAGEM[erro.codigo] : undefined
		if (texto) return texto
	}
	return 'Não foi possível pedir o acesso agora. Tente de novo.'
}
