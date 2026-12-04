/**
 * A porta de saída do Direct. Uma mensagem por chamada, de até 1000 bytes; devolve o `message_id` da Meta. Falha como
 * `FALHA_NO_ENVIO`, com `recusada: true` nos detalhes quando é certo que a mensagem não saiu.
 */
export abstract class InstagramMessenger {
	abstract send(recipientId: string, text: string): Promise<string>
}
