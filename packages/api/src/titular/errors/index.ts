export type DomainErrors =
	| 'PEDIDO_EM_ESTADO_INVALIDO'
	/** Recusar antes de a identidade estar confirmada só vale pelo motivo `IDENTIDADE_NAO_CONFIRMADA`. */
	| 'RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO'
	| 'CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO'
	| 'RECEBIDO_EM_NO_FUTURO'
	| 'TEXTO_OBRIGATORIO'
	| 'REENVIO_SEM_FALHA'
	| 'PEDIDO_CORROMPIDO'
	/** Pedido de cópia sem cópia gerada: responder ou mandar o link exige gerar antes. */
	| 'COPIA_NAO_GERADA'
	/** A cópia passou de `GUARDA_DA_COPIA_DIAS` e a rotina já a apagou (ou vai apagar). */
	| 'COPIA_EXPIRADA'
	| 'COPIA_EM_PEDIDO_DE_OUTRO_TIPO'
	/**
	 * O pedido sem titular, ou com dois (task 75): o titular é um cliente ou um lead da captura. Também o
	 * pedido que já não é do lead e alguém tenta passar ao cliente de novo.
	 */
	| 'PEDIDO_SEM_TITULAR'
	/** O titular era um lead sem cliente e foi apagado (D-35): o pedido encerrado ficou, sem ninguém a quem mandar nada. */
	| 'TITULAR_APAGADO'

export type ApplicationErrors =
	| 'PEDIDO_NAO_ENCONTRADO'
	/** O pedido de exclusão aberto no app, que a equipe tenta acolher (`AcolherPedidoDoApp`). */
	| 'PEDIDO_DO_APP_NAO_ENCONTRADO'
	| 'CLIENTE_NAO_ENCONTRADO'
	/** O lead da captura titular (task 75) que não existe: a busca da A15.1 estava velha (o lead foi fundido). */
	| 'LEAD_NAO_ENCONTRADO'
	/**
	 * A correção de e-mail ou endereço do lead da captura (task 75): ele só tem o nome e o WhatsApp que a pessoa
	 * deixou. O resto não existe para corrigir.
	 */
	| 'CAMPO_FORA_DO_LEAD'
	/** Nada a corrigir: nenhum campo veio, ou todos vieram iguais ao cadastro. */
	| 'CORRECAO_SEM_CAMPOS'
	/** O titular não tem e-mail, e a resposta não disse por onde foi entregue. */
	| 'RESPOSTA_SEM_CANAL'
	/** A resposta ainda tem o "[nome do banco]" da sugestão: sairia sem dizer com quem compartilhamos. */
	| 'RESPOSTA_SEM_NOME_DO_BANCO'
	/** O `.zip` passou de `MAXIMO_DA_COPIA_BYTES`. */
	| 'COPIA_GRANDE_DEMAIS'
	/** O link para copiar existe só para titular sem e-mail; com e-mail, o link vai pela resposta. */
	| 'TITULAR_TEM_EMAIL'
	/** O "Reenviar link" manda por e-mail; sem e-mail, o caminho é copiar o link (`LINK_COPIADO`). */
	| 'TITULAR_SEM_EMAIL'
	/** A rotina chegou e a cópia já não estava vencida (expirada por outra execução, ou gerada de novo). */
	| 'COPIA_JA_EXPIRADA'
	/**
	 * A eliminação aceita apagaria o lead sem cliente (D-35), mas ele tem outro pedido em aberto, que ficaria sem titular. A
	 * equipe responde ou recusa o outro antes.
	 */
	| 'OUTRO_PEDIDO_ABERTO'
