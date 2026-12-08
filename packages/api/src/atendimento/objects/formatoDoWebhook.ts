const OBJETOS = ['instagram', 'page', 'user', 'permissions', 'whatsapp_business_account']
const DA_ENTRADA = ['messaging', 'changes', 'standby']
/** O valor de `changes[].field`: o nome do campo assinado no painel da Meta. */
const ASSINADOS = [
	'messages',
	'message_echoes',
	'message_reactions',
	'messaging_postbacks',
	'messaging_referral',
	'messaging_seen',
	'comments',
	'mentions',
]
const DO_EVENTO = [
	'sender',
	'recipient',
	'timestamp',
	'message',
	'message_edit',
	'read',
	'reaction',
	'postback',
	'referral',
]
const DA_MENSAGEM = ['mid', 'text', 'attachments', 'referral', 'is_echo', 'is_deleted', 'is_unsupported']

const campo = (valor: unknown, nome: string): unknown =>
	(valor as Record<string, unknown> | null | undefined)?.[nome]

const itens = (pais: unknown[], nome: string): unknown[] =>
	pais.flatMap(pai => {
		const valor = campo(pai, nome)
		return Array.isArray(valor) ? valor : []
	})

const presentes = (prefixo: string, pais: unknown[], nomes: string[]) =>
	nomes.filter(nome => pais.some(pai => campo(pai, nome) !== undefined)).map(nome => `${prefixo}.${nome}`)

/**
 * O formato de um webhook de que nenhum evento foi lido, para o log: sem isto, a mensagem num formato que a Duda não conhece
 * fica igual a mensagem que não chegou. Tudo o que sai está escrito nas listas acima, e nada vem do corpo: nem valor, nem
 * nome de campo.
 */
export function formatoDoWebhook(corpo: unknown): string {
	const objeto = campo(corpo, 'object')
	const entradas = itens([corpo], 'entry')
	const mudancas = itens(entradas, 'changes')
	const eventos = [...itens(entradas, 'messaging'), ...mudancas.map(mudanca => campo(mudanca, 'value'))]
	const mensagens = eventos.map(evento => campo(evento, 'message'))
	const assinados = new Set(mudancas.map(mudanca => campo(mudanca, 'field')))
	const campos = [
		...presentes('entry', entradas, DA_ENTRADA),
		...ASSINADOS.filter(nome => assinados.has(nome)).map(nome => `field:${nome}`),
		...presentes('evento', eventos, DO_EVENTO),
		...presentes('message', mensagens, DA_MENSAGEM),
	]
	const tipo = objeto === undefined ? 'ausente' : (OBJETOS.find(nome => nome === objeto) ?? 'outro')
	return `objeto=${tipo} campos=${campos.join(',') || 'nenhum'}`
}
