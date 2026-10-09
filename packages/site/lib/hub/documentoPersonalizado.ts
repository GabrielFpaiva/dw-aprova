import { enviarAnexo, mensagemDoAnexo } from './anexo'
import { chamarApi, ErroDaApi } from './api'
import { diaMes } from './formatar'

/**
 * O documento personalizado (task 89, reunião de 08/10): a vaga fora da lista padrão que o corretor, o
 * correspondente ou o Gerente pede (nome e descrição) ou já anexa. Sem arquivo, fica pendente até alguém
 * anexar. Os limites são os da API (`DocumentoPersonalizado`, `CHECK` de `documento_personalizado`).
 */
export const MAXIMO_DO_NOME = 120
export const MAXIMO_DA_DESCRICAO = 500

const PREFIXO = 'vaga:'

/** A chave da linha (e do tipo escolhido no anexo) de uma vaga personalizada: não colide com os tipos. */
export function chaveDaVaga(id: string): string {
	return `${PREFIXO}${id}`
}

export function vagaDaChave(chave: string | null | undefined): string | null {
	return chave?.startsWith(PREFIXO) ? chave.slice(PREFIXO.length) : null
}

export interface PedidoDeDocumento {
	nome: string
	descricao: string
}

/** O que habilita o botão: a API recusa nome ou descrição em branco ou acima do limite. */
export function pedidoCompleto(pedido: PedidoDeDocumento): boolean {
	const nome = pedido.nome.trim()
	const descricao = pedido.descricao.trim()
	return (
		nome !== '' &&
		nome.length <= MAXIMO_DO_NOME &&
		descricao !== '' &&
		descricao.length <= MAXIMO_DA_DESCRICAO
	)
}

export function corpoDoPersonalizado(pedido: PedidoDeDocumento): PedidoDeDocumento {
	return { nome: pedido.nome.trim(), descricao: pedido.descricao.trim() }
}

/** "Com o salário de setembro · pedido por Rodrigo Caldas em 08/10": a linha do pedido sem arquivo. */
export function detalheDoPedido(vaga: {
	descricao: string
	pedidoPorNome: string | null
	pedidoEm: Date
}): string {
	const quem = vaga.pedidoPorNome ? ` por ${vaga.pedidoPorNome}` : ''
	return `${vaga.descricao} · pedido${quem} em ${diaMes(vaga.pedidoEm)}`
}

const MENSAGEM: Record<string, string> = {
	DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO: 'Esse pedido não é mais desta negociação. Atualize a página.',
	DOCUMENTO_NAO_ENCONTRADO: 'A negociação deste cliente não recebe mais documentos. Atualize a página.',
}

/** O texto da recusa ao pedir ou anexar; o resto é o do anexo comum (`mensagemDoAnexo`). */
export function mensagemDoPersonalizado(erro: unknown): string {
	if (erro instanceof ErroDaApi && erro.codigo && MENSAGEM[erro.codigo])
		return MENSAGEM[erro.codigo] as string
	if (erro instanceof ErroDaApi) return mensagemDoAnexo(erro)
	return 'Não foi possível enviar agora. Tente de novo.'
}

/**
 * Pede ou anexa o documento fora da lista (task 89). Sem arquivo, `POST /negociacoes/:id/documentos-personalizados`
 * abre o pedido; com arquivo, `POST /documentos/personalizados` abre a vaga e o envio juntos, e o resto
 * são os dois passos do anexo comum (o arquivo vai direto ao storage, depois `confirmar`).
 */
export async function enviarDocumentoPersonalizado(dados: {
	negociacaoId: string
	pedido: PedidoDeDocumento
	arquivo: File | null
}): Promise<void> {
	const corpo = corpoDoPersonalizado(dados.pedido)
	const arquivo = dados.arquivo
	if (!arquivo) {
		await chamarApi(`/negociacoes/${dados.negociacaoId}/documentos-personalizados`, { metodo: 'POST', corpo })
		return
	}
	await enviarAnexo({
		iniciar: () =>
			chamarApi<{ documentoId: string; uploadUrl: string }>('/documentos/personalizados', {
				metodo: 'POST',
				corpo: {
					negociacaoId: dados.negociacaoId,
					...corpo,
					nomeArquivo: arquivo.name,
					contentType: arquivo.type,
					tamanhoBytes: arquivo.size,
				},
			}),
		subir: url =>
			fetch(url, { method: 'PUT', headers: { 'Content-Type': arquivo.type }, body: arquivo }).then(
				r => r.ok,
				() => false,
			),
		confirmar: async id => {
			await chamarApi(`/documentos/${id}/confirmar`, { metodo: 'POST' })
		},
	})
}
