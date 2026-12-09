import type { Api } from '../api/rotasDaApi'
import type { MinhaCompra } from './compra'
import { contatoDoCorretor } from './corretor'

/** O mesmo teto do `ConversarNoChat` da API: acima dele ela recusa. */
export const TAMANHO_DA_MENSAGEM = 1000
export const PAGINA_DE_PRIVACIDADE = 'https://www.dwimoveisjp.com.br/privacidade'
export const SEM_RESPOSTA = 'Não consegui responder agora. A equipe da DW atende você pelo WhatsApp.'

export type Fala = {
	de: 'pessoa' | 'duda'
	texto: string
	/** Mostra o botão do WhatsApp embaixo desta fala. */
	whatsapp?: boolean
}

/**
 * A conversa com a Duda, só na memória do app (o cache das leituras): some ao fechar o app e ao sair da conta, e o aceite é
 * pedido de novo.
 */
export type ConversaComADuda = { aceitou: boolean; sessao: string | null; falas: Fala[] }

export const CONVERSA_VAZIA: ConversaComADuda = { aceitou: false, sessao: null, falas: [] }

/** A última fala é da pessoa: a Duda ainda está escrevendo. Vale também para quem saiu da tela e voltou. */
export const esperandoADuda = ({ falas }: ConversaComADuda): boolean => falas.at(-1)?.de === 'pessoa'

/**
 * Manda a última fala e devolve a conversa com a resposta. Nunca lança: o limite, a Duda desligada, a rede e o prazo viram uma
 * fala com o botão do WhatsApp, que é a saída de quem ficou sem resposta.
 */
export async function perguntar(
	api: Pick<Api, 'conversarNoChat'>,
	conversa: ConversaComADuda,
): Promise<ConversaComADuda> {
	const { falas, sessao } = conversa
	const comFalas = (novas: Fala[], outra = sessao) => ({
		...conversa,
		sessao: outra,
		falas: [...falas, ...novas],
	})
	const semResposta = () => comFalas([{ de: 'duda', texto: SEM_RESPOSTA, whatsapp: true }])
	try {
		const r = await api.conversarNoChat({
			texto: falas.at(-1)?.texto ?? '',
			...(sessao ? { sessao } : {}),
		})
		if (!r.respostas.length) return semResposta()
		const ultima = r.respostas.length - 1
		return comFalas(
			r.respostas.map((texto, i) => ({
				de: 'duda',
				texto,
				...(r.whatsapp && i === ultima ? { whatsapp: true } : {}),
			})),
			r.sessao,
		)
	} catch {
		return semResposta()
	}
}

/** O WhatsApp do corretor da compra, se houver; senão, o da DW. A mensagem pronta diz de onde a pessoa vem. */
export function whatsappDaDuda(compra: MinhaCompra | undefined): string {
	const corretor = compra?.tipo === 'negociacao' ? compra.negociacao.corretor : null
	const url = new URL(contatoDoCorretor(corretor).link)
	url.searchParams.set('text', 'Olá! Conversei com a Duda no app da DW e quero tirar uma dúvida.')
	return url.toString()
}
