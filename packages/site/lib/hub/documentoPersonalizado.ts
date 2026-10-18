import { enviarAnexo, mensagemDoAnexo } from './anexo'
import { chamarApi, ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'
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

/**
 * O texto da recusa ao pedir ou anexar; o resto é o do anexo comum (`mensagemDoAnexo`).
 * `telaAtualizada` diz se a releitura do limite novo deu certo: só então o texto afirma que a tela mudou.
 */
export function mensagemDoPersonalizado(erro: unknown, telaAtualizada = false): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo === 'ARQUIVO_ACIMA_DO_LIMITE')
		return `O arquivo passa do limite de tamanho, que mudou. ${
			telaAtualizada
				? 'A tela foi atualizada: escolha um arquivo menor.'
				: 'Atualize a página para ver a situação de agora.'
		}`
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

/** Task 97: cancela o pedido sem arquivo (`DELETE /documentos/personalizados/:id`). */
export async function cancelarPedido(id: string): Promise<void> {
	await chamarApi(`/documentos/personalizados/${id}`, { metodo: 'DELETE' })
}

/** Retira só o pedido apagado das leituras B09/D05 (`personalizados`) e C02 (`pedidos`). */
export function semPedidoCancelado<
	T extends { personalizados?: { id: string }[]; pedidos?: { id: string }[] },
>(dados: T | undefined, id: string): T | undefined {
	if (dados === undefined) return dados
	return {
		...dados,
		...(dados.personalizados === undefined
			? {}
			: { personalizados: dados.personalizados.filter(pedido => pedido.id !== id) }),
		...(dados.pedidos === undefined ? {} : { pedidos: dados.pedidos.filter(pedido => pedido.id !== id) }),
	}
}

/** DELETE confirmado não se repete por causa da falha do GET que vem depois (review da #226). */
export async function cancelarPedidoEAtualizar(
	pedido: { id: string; nome: string },
	tela: {
		removerDaLista: (id: string) => Promise<void>
		recarregar: () => Promise<boolean>
		fechar: () => void
		avisar: (texto: string) => void
	},
	cancelar: (id: string) => Promise<void> = cancelarPedido,
): Promise<void> {
	await cancelar(pedido.id)
	let telaAtualizada = false
	try {
		await tela.removerDaLista(pedido.id)
		telaAtualizada = await tela.recarregar()
	} catch {
		// O pedido já foi apagado: feche sem sugerir outra tentativa de DELETE.
	}
	tela.fechar()
	tela.avisar(
		`O pedido de ${pedido.nome} foi cancelado.${telaAtualizada ? '' : ' Não foi possível atualizar a tela. Atualize a página.'}`,
	)
}

const RECUSA_DO_CANCELAMENTO: Record<string, string> = {
	PEDIDO_COM_ANEXO: 'Este pedido já tem arquivo, então não dá mais para cancelar.',
	PEDIDO_DE_OUTRA_PESSOA: 'Só quem pediu, ou o Gerente, cancela este pedido.',
	DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO: 'Este pedido não existe mais.',
}

/** O texto da recusa ao cancelar um pedido (task 97). */
export function mensagemDoCancelamento(erro: unknown, telaAtualizada = true): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo && RECUSA_DO_CANCELAMENTO[erro.codigo]) {
		const atualizacao = telaAtualizada
			? 'A tela foi atualizada.'
			: 'Não foi possível atualizar a tela. Atualize a página.'
		return `${RECUSA_DO_CANCELAMENTO[erro.codigo]} ${atualizacao}`
	}
	return 'Não foi possível cancelar agora. Tente de novo.'
}

/**
 * A recusa que diz que a tela está velha (o pedido ganhou arquivo, sumiu, ou não é de quem lê): o diálogo
 * fecha e a tela relê, em vez de deixar um "Cancelar pedido" que nunca vai dar certo. A falha de rede fica.
 */
export function encerraOCancelamento(erro: unknown): boolean {
	return erro instanceof ErroDaApi && erro.codigo !== null && erro.codigo in RECUSA_DO_CANCELAMENTO
}

/** A recusa terminal fecha o diálogo depois da tentativa de reler a tela (review da #226). */
export async function encerrarCancelamentoRecusado(
	erro: unknown,
	tela: { recarregar: () => Promise<boolean>; fechar: () => void; avisar: (texto: string) => void },
): Promise<void> {
	let telaAtualizada = true
	try {
		telaAtualizada = await tela.recarregar()
	} catch {
		// O DELETE já foi recusado: a falha do GET não pode manter o diálogo bloqueado.
		telaAtualizada = false
	}
	tela.fechar()
	tela.avisar(mensagemDoCancelamento(erro, telaAtualizada))
}
