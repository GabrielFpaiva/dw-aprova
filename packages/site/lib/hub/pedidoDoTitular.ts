import { aAcaoPodeTerAcontecido, ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * Os limites de caracteres dos campos de texto do pedido do titular, os mesmos do zod da API — o
 * `maxLength` dos diálogos (A15.1, A16) para antes do 400. Mudou lá, muda aqui.
 */
/** Descrição (A15.1), pausa e comentário: `TextoSchema` em `api/src/titular/usecases/carregarPedido.ts`. */
export const LIMITE_DO_TEXTO = 2000
/** O texto da resposta e o da recusa: `ResponderPedido.ts` e `RecusarPedido.ts`. */
export const LIMITE_DO_TEXTO_DA_RESPOSTA = 5000
/** O complemento da recusa: `RecusarPedido.ts`. */
export const LIMITE_DO_COMPLEMENTO = 1000

/**
 * O aviso de um campo que passou do limite. Conta o texto aparado, como a API (`.trim().max(N)`), e não
 * corta nada: o `maxLength` nativo descartava a colagem em silêncio (a resposta saía cortada no meio).
 */
export function erroDoLimite(texto: string, limite: number): string | undefined {
	if (texto.trim().length <= limite) return undefined
	return `Passou do limite de ${limite.toLocaleString('pt-BR')} caracteres. Encurte o texto.`
}

/**
 * Task 101, A20: nas ações de texto, o 400 do zod é o texto que passou do limite — os outros campos
 * delas são escolhas da tela. Na correção não: lá o 400 é e-mail, telefone ou nome fora do formato.
 */
const ACIMA_DO_LIMITE = 'O texto passou do limite de caracteres. Encurte e envie de novo.'
const ACOES_DE_TEXTO = new Set(['pausa', 'resposta', 'recusa', 'comentarios'])

const ERRO_DO_PEDIDO: Record<string, string> = {
	PEDIDO_EM_ESTADO_INVALIDO: 'O pedido mudou enquanto você estava aqui. Recarregue a página.',
	RESPOSTA_SEM_CANAL: 'O titular não tem e-mail: escolha por onde a resposta foi entregue.',
	RESPOSTA_SEM_NOME_DO_BANCO:
		'Troque "[nome do banco]" pelo banco que analisa o crédito deste titular antes de enviar.',
	CORRECAO_SEM_CAMPOS: 'Nada mudou: altere pelo menos um campo antes de salvar.',
	CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO: 'Só pedido de correção altera o cadastro.',
	RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO:
		'Sem identidade confirmada, ou com o prazo pausado, só dá para recusar por identidade não confirmada.',
	REENVIO_SEM_FALHA: 'A resposta já foi entregue.',
	COPIA_NAO_GERADA: 'Gere a cópia antes de responder: os links vão junto com a resposta.',
	COPIA_EXPIRADA: 'A cópia expirou. Gere de novo antes de continuar.',
	COPIA_GRANDE_DEMAIS: 'Os documentos do titular passam de 50 MB e não cabem numa cópia só.',
	TITULAR_SEM_EMAIL: 'O titular não tem e-mail: copie os links e mande pelo telefone cadastrado.',
	TITULAR_TEM_EMAIL: 'O titular tem e-mail: os links vão pela resposta.',
	CAMPO_FORA_DO_LEAD: 'O lead da página de contato só tem o nome e o WhatsApp: são os dois que se corrigem.',
	TELEFONE_DE_OUTRO_LEAD:
		'Outro lead da página de contato já tem esse WhatsApp. Se for a mesma pessoa, vincule os dois ao cliente na fila de leads.',
	LEAD_NAO_ENCONTRADO: 'O lead deste pedido não está mais na fila. Recarregue a página.',
	OUTRO_PEDIDO_ABERTO:
		'Este lead tem um pedido de cópia, correção ou compartilhamento em aberto. Responda ou recuse esse pedido antes: a eliminação apaga o lead.',
	TITULAR_APAGADO: 'O titular deste pedido foi apagado: não há mais a quem mandar.',
}

const codigoDe = (erro: unknown) => (erro instanceof ErroDaApi ? erro.codigo : null)

/**
 * O erro de uma ação da A16 como a tela o diz (`acao` é o caminho do POST: `pausa`, `resposta`…);
 * o 401, o 403 e a falha depois do commit antes (task 48).
 */
export function mensagemDoErroDoPedido(erro: unknown, acao?: string): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	const codigo = codigoDe(erro)
	if (codigo === 'ENTRADA_INVALIDA' && acao && ACOES_DE_TEXTO.has(acao)) return ACIMA_DO_LIMITE
	return (codigo && ERRO_DO_PEDIDO[codigo]) || 'Não foi possível concluir. Tente de novo.'
}

const ERRO_DO_REGISTRO: Record<string, string> = {
	CLIENTE_NAO_ENCONTRADO: 'Esse titular não está mais no cadastro. Busque de novo.',
	LEAD_NAO_ENCONTRADO:
		'Esse lead não está mais na fila: pode ter sido vinculado a um cliente. Busque de novo.',
	RECEBIDO_EM_NO_FUTURO: 'A data do pedido não pode ser futura.',
}

/**
 * O erro ao registrar o pedido (A15.1). Task 101, A21: o mapa não passava pelo texto geral, e o
 * "Tente de novo" de um 500 depois do commit registrava o pedido em dobro. Na 2ª revisão da PR E, o texto
 * da falha depois do commit manda à lista, onde o pedido novo aparece; a tela trava o primário junto.
 */
export function mensagemDoRegistroDoPedido(erro: unknown): string {
	const geral = textoGeralDaAcao(erro)
	if (geral && aAcaoPodeTerAcontecido(erro))
		return 'O pedido chegou ao servidor e pode já ter sido registrado. Feche e confira a lista antes de registrar de novo.'
	const codigo = codigoDe(erro)
	return geral ?? ((codigo && ERRO_DO_REGISTRO[codigo]) || 'Não foi possível registrar. Tente de novo.')
}
