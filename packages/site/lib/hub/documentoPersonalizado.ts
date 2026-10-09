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
 * O corpo do primeiro passo do anexo (`POST /documentos/personalizados`). Sem `vagaId`, abre a vaga com o
 * nome e a descrição; com ela, anexa na vaga que uma tentativa anterior já abriu (review da #222): mandar
 * nome e descrição de novo abriria um segundo pedido igual, e o primeiro ficaria pendente para sempre.
 */
export function corpoDoAnexoPersonalizado(dados: {
	negociacaoId: string
	pedido: PedidoDeDocumento
	arquivo: { name: string; type: string; size: number }
	vagaId: string | null
}) {
	const arquivo = {
		nomeArquivo: dados.arquivo.name,
		contentType: dados.arquivo.type,
		tamanhoBytes: dados.arquivo.size,
	}
	return dados.vagaId
		? { negociacaoId: dados.negociacaoId, personalizadoId: dados.vagaId, ...arquivo }
		: { negociacaoId: dados.negociacaoId, ...corpoDoPersonalizado(dados.pedido), ...arquivo }
}

/**
 * Pede ou anexa o documento fora da lista (task 89). Sem arquivo, `POST /negociacoes/:id/documentos-personalizados`
 * abre o pedido; com arquivo, `POST /documentos/personalizados` abre a vaga e o envio juntos, e o resto
 * são os dois passos do anexo comum (o arquivo vai direto ao storage, depois `confirmar`).
 *
 * `aoAbrirVaga` diz a vaga assim que a API a abre, para a tentativa seguinte (se o envio falhar depois)
 * mandar `vagaId` e anexar nela.
 */
export async function enviarDocumentoPersonalizado(dados: {
	negociacaoId: string
	pedido: PedidoDeDocumento
	arquivo: File | null
	vagaId?: string | null
	aoAbrirVaga?: (vagaId: string) => void
}): Promise<void> {
	const arquivo = dados.arquivo
	if (!arquivo) {
		// a vaga já existe (uma tentativa com arquivo a abriu): o pedido está feito
		if (dados.vagaId) return
		await chamarApi(`/negociacoes/${dados.negociacaoId}/documentos-personalizados`, {
			metodo: 'POST',
			corpo: corpoDoPersonalizado(dados.pedido),
		})
		return
	}
	await enviarAnexo({
		iniciar: async () => {
			const aberto = await chamarApi<{ documentoId: string; personalizadoId: string; uploadUrl: string }>(
				'/documentos/personalizados',
				{
					metodo: 'POST',
					corpo: corpoDoAnexoPersonalizado({
						negociacaoId: dados.negociacaoId,
						pedido: dados.pedido,
						arquivo,
						vagaId: dados.vagaId ?? null,
					}),
				},
			)
			if (aberto.personalizadoId) dados.aoAbrirVaga?.(aberto.personalizadoId)
			return aberto
		},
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
