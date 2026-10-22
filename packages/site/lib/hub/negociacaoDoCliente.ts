import type { EtapaCliente } from '@/components/hub/etapas'
import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'
import { destinoDaNovaNegociacao } from './novaNegociacao'

/** O que a leitura da B16 traz em `interesseVivoUnico` (API, `DetalheDoCliente`). */
export interface InteresseVivoUnico {
	id: string
	empreendimentoId: string
	preferenciaAndar: string | null
}

const ANTES_DA_ESCOLHA: ReadonlySet<EtapaCliente> = new Set([
	'SEM_NEGOCIACAO',
	'INTERESSE_RECEBIDO',
	'VISITA_AGENDADA',
])

/** O corpo de `POST /negociacoes/direta` que o "Iniciar negociação" da B16 manda (106.4). */
export interface PedidoDeAbrirDireto {
	clienteId: string
	empreendimentoId: string
	preferenciaAndar: string
	/**
	 * O único interesse vivo que a B16 leu (review da #332): a API confere que ele ainda é o único vivo, com este
	 * empreendimento e andar, e recusa com `INTERESSE_MUDOU`. A API de antes ignora a chave e abre como antes.
	 */
	interesseId: string
}

/** O que o "Iniciar negociação" da B16 faz: abrir a negociação ali mesmo, ou levar a outra tela. */
export type AcaoDeAbrirNegociacao =
	| { tipo: 'abrir'; pedido: PedidoDeAbrirDireto }
	| { tipo: 'navegar'; destino: string }

/**
 * O "Iniciar negociação" da B16, ou `null` quando já há negociação viva ou o crédito está pendente.
 *
 * 106.4, decisão do P.O. de 22/10: "a negociação nasce direto, sem passar pela lista". Antes da escolha, com o
 * único interesse vivo e o andar dele, a negociação abre na própria B16 (`POST /negociacoes/direta`, que
 * reaproveita esse interesse, pelo id, e recusa se ele mudou desde a leitura). Sem o andar, ou fora desse caso, o
 * destino de `destinoDeAbrirNegociacao`.
 */
export function acaoDeAbrirNegociacao(
	etapa: EtapaCliente,
	clienteId: string,
	creditoPendente = false,
	interesseVivoUnico?: InteresseVivoUnico | null,
): AcaoDeAbrirNegociacao | null {
	if (!creditoPendente && ANTES_DA_ESCOLHA.has(etapa) && interesseVivoUnico?.preferenciaAndar)
		return {
			tipo: 'abrir',
			pedido: {
				clienteId,
				empreendimentoId: interesseVivoUnico.empreendimentoId,
				preferenciaAndar: interesseVivoUnico.preferenciaAndar,
				interesseId: interesseVivoUnico.id,
			},
		}
	const destino = destinoDeAbrirNegociacao(etapa, clienteId, creditoPendente, interesseVivoUnico)
	return destino ? { tipo: 'navegar', destino } : null
}

/**
 * O texto do card "Iniciar a negociação" da B16. Abrindo direto (106.4) não há o que escolher: a negociação abre
 * no imóvel do interesse. Levando à B10 (ou à B07), o corretor escolhe com o cliente.
 */
export function detalheDeAbrirNegociacao(
	creditoPendente: boolean,
	acao: AcaoDeAbrirNegociacao | null,
): string {
	if (creditoPendente)
		return 'O lead do cliente ainda não foi liberado. A negociação abre depois da liberação, em Meus leads.'
	if (acao?.tipo === 'abrir') return 'Abra a negociação no imóvel que o cliente escolheu.'
	return 'Escolha o imóvel e o andar com o cliente para começar.'
}

/**
 * Para onde o "Iniciar negociação" da B16 leva quando não abre direto, ou `null` quando já há negociação viva.
 *
 * Com a unidade escolhida, a B07 confirma o interesse que já existe. Antes disso (teste de 28/09),
 * a B10 abre em modo de escolha: o corretor escolhe o empreendimento e o andar e a negociação abre num
 * passo (`POST /negociacoes/direta`), sem passar pelo funil. Com o único interesse vivo sem andar (106.4),
 * a B10 abre com o empreendimento dele primeiro.
 */
export function destinoDeAbrirNegociacao(
	etapa: EtapaCliente,
	clienteId: string,
	/**
	 * O `creditoPendente` da API: o lead espera a liberação (ou a jornada foi bloqueada antes da task
	 * 58), e a API recusaria (anexo B, item 22).
	 */
	creditoPendente = false,
	/**
	 * O único interesse vivo do cliente, como a API o decide (task 106.4): o site não recalcula "vivo". Nulo
	 * ou ausente (a API de antes não manda a chave): o destino de antes.
	 */
	interesseVivoUnico?: InteresseVivoUnico | null,
): string | null {
	if (creditoPendente) return null
	if (etapa === 'UNIDADE_ESCOLHIDA') return destinoDaNovaNegociacao(clienteId, interesseVivoUnico?.id)
	if (!ANTES_DA_ESCOLHA.has(etapa)) return null
	const base = `/dwhub/imoveis?cliente=${clienteId}&abrir=1`
	if (!interesseVivoUnico) return base
	return `${base}&empreendimento=${encodeURIComponent(interesseVivoUnico.empreendimentoId)}`
}

/**
 * Para onde o "Registrar interesse" da B16 leva (task 17), ou `null` com negociação viva: aí a
 * unidade já está bloqueada para o cliente e um interesse a mais não leva a lugar nenhum. A B10 abre
 * em modo de escolha e o `POST /clientes/:id/interesses` registra pela carteira do corretor.
 */
export function destinoDeRegistrarInteresse(etapa: EtapaCliente, clienteId: string): string | null {
	if (etapa === 'UNIDADE_ESCOLHIDA' || ANTES_DA_ESCOLHA.has(etapa))
		return `/dwhub/imoveis?cliente=${clienteId}`
	return null
}

/** Registrado o interesse na B10, a volta é ao cliente, onde ele aparece (jornada, unidade e aba). */
export function destinoDepoisDoInteresse(clienteId: string): string {
	return `/dwhub/clientes/${clienteId}`
}

const MENSAGEM_DE_ABRIR: Record<string, string> = {
	UNIDADE_INDISPONIVEL: 'Essa unidade acabou de sair do estoque. Escolha outra.',
	UNIDADE_JA_EM_NEGOCIACAO: 'Essa unidade acabou de sair do estoque. Escolha outra.',
	CLIENTE_JA_NEGOCIA: 'Este cliente já tem uma negociação aberta. Continue por ela, na página do cliente.',
	// o código é de quando o Serasa decidia; desde a task 58 é o lead vivo, que está em Meus leads
	CREDITO_NAO_LIBERADO:
		'O lead deste cliente ainda não foi liberado. A negociação abre depois da liberação, em Meus leads.',
	// task 93: sem unidade, quem recusa é o empreendimento
	EMPREENDIMENTO_INDISPONIVEL: 'Esse empreendimento saiu da venda. Escolha outro.',
	EMPREENDIMENTO_SEM_VALOR:
		'Este empreendimento está sem valor. Peça ao Gerente para informar o valor em Imóveis.',
	CLIENTE_NAO_ENCONTRADO: 'Este cliente não está mais na sua carteira. Volte a Clientes e atualize a página.',
	INTERESSE_NAO_ENCONTRADO: 'Este interesse não está mais na sua carteira. Atualize a página do cliente.',
	INTERESSE_JA_REGISTRADO: 'Este interesse acabou de ser registrado em outra tela. Tente abrir de novo.',
	VISITA_AGENDADA_EM_ABERTO:
		'Há uma visita agendada para esse imóvel. Conclua ou cancele a visita em Interesses antes de abrir.',
	// a B16 abriu pelo único interesse vivo, e outra aba o mudou depois da leitura (review da #332)
	INTERESSE_MUDOU: 'O interesse do cliente mudou. Confira a página antes de abrir a negociação.',
}

/**
 * O erro do "Iniciar negociação" da B10 e da B16 (`POST /negociacoes/direta`, 106.4), na tela e não num
 * `window.alert` (anexo B, item 22). O `CREDITO_NAO_LIBERADO` é o lead vivo (task 58), e manda a Meus leads.
 */
export function mensagemDeAbrirNegociacao(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	// o mesmo código, com o motivo da pré-aprovação do app (task 29, frente 4, P5): não é o lead
	if (ePreAprovacaoPendente(erro))
		return 'A pré-aprovação do cliente no app ainda não saiu. A negociação abre depois dela.'
	const texto = erro instanceof ErroDaApi && erro.codigo ? MENSAGEM_DE_ABRIR[erro.codigo] : undefined
	return texto ?? 'Não foi possível abrir a negociação agora. Tente de novo.'
}

const FRASE_SEM_RELEITURA = 'Atualize a página para ver a situação de agora.'

/**
 * O texto da recusa ou da falha depois do commit, depois da releitura (`recarregarComResultado`). Com ela
 * caída, a tela ainda mostra o dado de antes, e o texto manda atualizar a página (revisão da 106.4, como o
 * `mensagemDoEncerramentoDoLead`). O texto que já termina em "Atualize a página." ganha a frase no lugar.
 */
export function textoSemReleitura(texto: string, relida: boolean): string {
	if (relida) return texto
	return texto.endsWith('Atualize a página.')
		? texto.replace(/Atualize a página\.$/, FRASE_SEM_RELEITURA)
		: `${texto} ${FRASE_SEM_RELEITURA}`
}

/**
 * A trava da pré-aprovação do app (task 29, frente 4, P5): o `CREDITO_NAO_LIBERADO` de sempre, com
 * `motivo = 'PRE_APROVACAO'` nos detalhes. Sem o motivo é o lead não liberado (task 58).
 */
export function ePreAprovacaoPendente(erro: unknown): boolean {
	return (
		erro instanceof ErroDaApi &&
		erro.codigo === 'CREDITO_NAO_LIBERADO' &&
		erro.detalhes.motivo === 'PRE_APROVACAO'
	)
}

/** A leitura do detalhe do cliente (A04/B16), a chave do `useLeitura` dele. */
export function caminhoDoCliente(clienteId: string): string {
	return `/hub/admin/clientes/${clienteId}`
}

/** A leitura da aba de interesses do cliente. */
export function caminhoDosInteressesDoCliente(clienteId: string): string {
	return `${caminhoDoCliente(clienteId)}/interesses`
}

/** O que reler antes de voltar ao cliente com o interesse registrado: ele aparece nas duas. */
export function leiturasDepoisDoInteresse(clienteId: string): string[] {
	return [caminhoDoCliente(clienteId), caminhoDosInteressesDoCliente(clienteId)]
}
