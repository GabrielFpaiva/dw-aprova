import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'
import { ePreAprovacaoPendente } from './negociacaoDoCliente'
import { PREFERENCIAS_DE_ANDAR, type PreferenciaDeAndar } from './preferenciaDeAndar'

/**
 * A corrida que a B12 conta. A API não diz quem ganhou — `UNIDADE_INDISPONIVEL` e
 * `UNIDADE_JA_EM_NEGOCIACAO` são a mesma notícia para quem perdeu.
 */
export function ehCorridaPelaUnidade(erro: unknown): boolean {
	return (
		erro instanceof ErroDaApi &&
		(erro.codigo === 'UNIDADE_INDISPONIVEL' || erro.codigo === 'UNIDADE_JA_EM_NEGOCIACAO')
	)
}

/** A4: o empreendimento saiu da venda; a B07 relê a lista, que passa a mostrá-lo indisponível. */
export function empreendimentoSaiuDaVenda(erro: unknown): boolean {
	return erro instanceof ErroDaApi && erro.codigo === 'EMPREENDIMENTO_INDISPONIVEL'
}

/**
 * O texto da B12, por código (A5): `UNIDADE_JA_EM_NEGOCIACAO` é a corrida; `UNIDADE_INDISPONIVEL` é a unidade
 * que saiu do estoque por outro motivo, e não se promete "outra negociação".
 */
export function explicacaoDaCorrida(erro: unknown, cliente: string): string {
	const nome = cliente.split(' ')[0] || 'cliente'
	if (erro instanceof ErroDaApi && erro.codigo === 'UNIDADE_INDISPONIVEL')
		return `Essa unidade saiu do estoque antes de você confirmar. Nada foi registrado para o ${nome}.`
	return `Outra negociação foi iniciada nessa unidade antes de você confirmar. A unidade saiu do estoque e nada foi registrado para o ${nome}.`
}

const GENERICA = 'Não foi possível iniciar a negociação. Tente de novo.'

/**
 * O texto de cada recusa do `POST /negociacoes` que não é a corrida (anexo B, item 2): antes, o
 * `throw` sumia calado e o botão só voltava a "Confirmar bloqueio".
 */
export function mensagemDaNovaNegociacao(erro: unknown, cliente: string, relida = true): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	const nome = cliente.split(' ')[0] || 'cliente'
	switch (erro.codigo) {
		case 'INTERESSE_NAO_ESTA_PRONTO':
			return `${nome} ainda não escolheu esse imóvel. Registre a escolha em Interesses antes de iniciar.`
		case 'CLIENTE_JA_NEGOCIA':
			return `${nome} já tem uma negociação aberta. Continue por ela, na página do cliente.`
		case 'CREDITO_NAO_LIBERADO':
			// com o motivo, é a pré-aprovação do cliente do app (task 29, frente 4, P5)
			if (ePreAprovacaoPendente(erro))
				return `A pré-aprovação de ${nome} no app ainda não saiu. A negociação abre depois dela.`
			// o código é de quando o Serasa decidia; desde a task 58 é o lead vivo
			return `O lead de ${nome} ainda não foi liberado. A negociação abre depois da liberação, em Meus leads.`
		case 'INTERESSE_NAO_ENCONTRADO':
			return 'Esse interesse não está mais ativo. Atualize a página.'
		case 'EMPREENDIMENTO_INDISPONIVEL':
			// só diz "atualizada" se a releitura deu certo; com ela caída, a tela ainda mostra o dado velho
			return relida
				? 'Esse empreendimento saiu da venda. A lista foi atualizada.'
				: 'Esse empreendimento saiu da venda. Atualize a página para ver a situação de agora.'
		default:
			return GENERICA
	}
}

/**
 * A B07 de um cliente. Com `interesseId`, a tela já abre com aquele interesse marcado: a B05 sabia
 * qual linha foi clicada e a URL perdia (anexo B, item 3).
 */
export function destinoDaNovaNegociacao(clienteId: string, interesseId?: string): string {
	const base = `/dwhub/negociacoes/nova?cliente=${encodeURIComponent(clienteId)}`
	return interesseId ? `${base}&interesse=${encodeURIComponent(interesseId)}` : base
}

/**
 * O interesse marcado na B07: o que o corretor escolheu na tela; senão, o que veio pedido na URL,
 * se ainda for escolhível; senão, a primeira disponível, que é o que ele quase sempre quer.
 */
export function unidadeMarcada(
	opcoes: readonly { interesseId: string; disponivel: boolean }[],
	escolhido: string | null,
	pedido: string | null,
): string | null {
	if (escolhido) return escolhido
	const doPedido = opcoes.find(o => o.interesseId === pedido && o.disponivel)
	return doPedido?.interesseId ?? opcoes.find(o => o.disponivel)?.interesseId ?? null
}

/**
 * A mesma regra do `z.uuid()` do zod 4 que a API aplica ao `clienteId` (`NovaNegociacaoInputSchema`).
 * O site não declara `zod`, então a expressão é a de `uuid()` em `zod/v4/core/regexes.js` (zod 4.5.4):
 * versão 1–8 no 13º dígito, variante 8–b no 17º, mais o UUID nulo e o máximo.
 */
const UUID_DO_ZOD =
	/^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/

/** O `?cliente=` da B07 só vale se a API o aceitaria; senão a tela nem chama (item 10). */
export function clienteDaUrl(valor: string | null | undefined): string | null {
	return valor && UUID_DO_ZOD.test(valor) ? valor : null
}

/**
 * O que a B10 em modo "abrir" prepara a partir do `?empreendimento=` e do `&andar=` (106.4, C-A12). O
 * empreendimento só vale com a régua de uuid da API e se está na lista lida (saiu da venda, ou o id é de
 * outro lugar: a B10 abre como sempre). O andar só vale se for um dos valores de `PreferenciaAndar` da API,
 * escrito igual; fora deles é ignorado e o cartão vem primeiro sem preferência. Nada é gravado: a escrita é
 * o clique.
 */
export function preparoDaB10(
	empreendimento: string | null | undefined,
	andar: string | null | undefined,
	lidos: readonly { id: string }[],
): { empreendimentoId: string; preferencia: PreferenciaDeAndar | undefined } | null {
	const empreendimentoId = clienteDaUrl(empreendimento)
	if (!empreendimentoId || !lidos.some(e => e.id === empreendimentoId)) return null
	const preferencia = PREFERENCIAS_DE_ANDAR.find(p => p.id === andar)?.id
	return { empreendimentoId, preferencia }
}

/** O cartão do empreendimento preparado vem primeiro; os outros ficam na ordem em que vieram. */
export function empreendimentoPrimeiro<T extends { id: string }>(
	lista: readonly T[],
	id: string | null,
): T[] {
	const alvo = lista.find(e => e.id === id)
	return alvo ? [alvo, ...lista.filter(e => e !== alvo)] : [...lista]
}
