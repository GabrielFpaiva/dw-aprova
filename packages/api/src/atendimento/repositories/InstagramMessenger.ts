/** A porta de saída do Direct. Uma mensagem por chamada, de até 1000 bytes; devolve o `message_id` da Meta. */
export abstract class InstagramMessenger {
	abstract send(recipientId: string, text: string): Promise<string>
}
