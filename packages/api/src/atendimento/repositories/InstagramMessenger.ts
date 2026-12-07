export interface PerfilNoInstagram {
	nome: string | null
	username: string | null
}

/**
 * A porta de saída do Direct. Uma mensagem por chamada, de até 1000 bytes; devolve o `message_id` da Meta. Falha como
 * `FALHA_NO_ENVIO`, com `recusada: true` nos detalhes quando é certo que a mensagem não saiu.
 */
export abstract class InstagramMessenger {
	abstract send(recipientId: string, text: string): Promise<string>

	/**
	 * O nome e o @ da pessoa no Instagram, para o e-mail ao Gabriel (D-15). Só esses dois campos, e nada guardado. `null`
	 * em qualquer falha (a pessoa bloqueou a DW, a rede): quem chama segue sem eles.
	 */
	abstract perfil(igsid: string): Promise<PerfilNoInstagram | null>
}
