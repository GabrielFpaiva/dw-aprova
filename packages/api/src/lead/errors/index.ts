export type DomainErrors =
	| 'TRANSICAO_INVALIDA'
	/** O "Avançar para…" da gerente: o lead está fora do atendimento (recuperado, sem possibilidade). */
	| 'FORCAR_DE_ETAPA_ENCERRADA'
	/** O "Avançar para…" da gerente: o destino não é etapa do atendimento, ou é a atual. */
	| 'ETAPA_DE_DESTINO_INVALIDA'
	| 'MOTIVO_OBRIGATORIO'
	| 'LIBERACAO_EXIGE_MOTIVO'
	/** O lead da captura sem nome ou sem telefone (task 60): sem CPF, o contato é tudo o que ele tem. */
	| 'CONTATO_OBRIGATORIO'
	/** O envio ao corretor passou dos 5 minutos sem resposta (task 63): o lead voltou ao Gerente. */
	| 'ENVIO_EXPIRADO'
	/** Responsável próprio é só do lead da captura; o do lead com cliente mora no cliente (task 63). */
	| 'RESPONSAVEL_E_DO_CLIENTE'
	/** O envio já foi aceito ou recusado. */
	| 'ENVIO_JA_RESPONDIDO'
	/** A triagem `OUTRO` sem descrição (task 62): "outro" sozinho não diz nada a quem lê a fila. */
	| 'DESCRICAO_OBRIGATORIA'
	/** Retomar a triagem que não está delegada (task 62): a tela estava velha; ela relê a fila. */
	| 'TRIAGEM_NAO_DELEGADA'
	/**
	 * O lead já tem cliente (task 75): não se vincula de novo, não se funde como lead da captura, e o contato
	 * dele se corrige no cadastro do cliente. A A02 estava velha: relê.
	 */
	| 'LEAD_JA_VINCULADO'

export type ApplicationErrors =
	| 'LEAD_NAO_ENCONTRADO'
	/**
	 * A pausa da distribuição (21/12) de quem não recebe lead da distribuição: não é corretor, ou está inativo.
	 */
	| 'PESSOA_FORA_DO_RODIZIO'
	/**
	 * O lead não sai pela guarda de 12 meses (D-35): teve contato desde o limite, ganhou cliente, tem envio esperando aceite
	 * ou pedido do titular em aberto. Na rotina é corrida perdida, não falha.
	 */
	| 'LEAD_AINDA_EM_USO'
	| 'LEAD_JA_ABERTO'
	| 'CLIENTE_NAO_ENCONTRADO'
	| 'JORNADA_NAO_BLOQUEADA'
	/**
	 * Liberar o lead de quem não tem jornada (review da #183): desde a task 60 o lead vivo não segura a
	 * negociação, e não há bloqueio a desfazer.
	 */
	| 'NADA_A_LIBERAR'
	/** O cliente já tem negociação viva: lead para ele travaria a venda em andamento. */
	| 'CLIENTE_EM_NEGOCIACAO'
	/** Task 63: o envio não existe, ou é de outro corretor (não se conta que existe). */
	| 'ENVIO_NAO_ENCONTRADO'
	/** O destino do envio não é corretor ativo. */
	| 'CORRETOR_INVALIDO'
	/**
	 * O lead saiu da fila do Gerente: encerrado sem possibilidade ou com negociação viva (a régua da A02).
	 * Não há o que enviar nem o que aceitar (task 63), nem o que delegar ou triar pela C01: a tela estava
	 * velha, e a delegação ficaria onde nenhuma lista a mostra (task 62, review da #187).
	 */
	| 'LEAD_FORA_DA_FILA'
	/** O corretor escolhido já é o responsável: o envio não mudaria nada. */
	| 'JA_E_O_RESPONSAVEL'
	/**
	 * Há um envio da gerente ainda dentro dos 5 minutos: um envio vivo por lead (decisão 6). O da distribuição não
	 * barra: a gerente tira o lead dela na hora (decisão de 22/12).
	 */
	| 'ENVIO_EM_ANDAMENTO'
	/**
	 * O aceite (ou a recusa) de um envio da distribuição que a gerente tirou do corretor ao mandar o lead à mão (decisão
	 * de 22/12): o envio acabou ali, e o lead saiu da lista dele.
	 */
	| 'ENVIO_RETIRADO'
	/** Delegar a triagem (task 62) a quem não é correspondente ativo: ninguém a leria. */
	| 'CORRESPONDENTE_INVALIDO'
	/**
	 * O vínculo do lead da captura (task 75) a um cliente que já tem corretor, com o lead de outro: o Gerente
	 * escolhe antes (envia o lead ao corretor do cliente). Nada é gravado.
	 */
	| 'CLIENTE_DE_OUTRO_CORRETOR'
	/**
	 * A correção a pedido do titular (task 75) daria ao lead da captura o WhatsApp de outro lead da captura
	 * (`lead_captura_telefone_unq`): os dois seriam a mesma pessoa, que o Gerente vincula. O "Novo lead" sem
	 * CPF (04/11) com o WhatsApp de um lead da captura na fila recusa pelo mesmo motivo.
	 */
	| 'TELEFONE_DE_OUTRO_LEAD'
	/**
	 * O responsável do lead não é o que a tela mostrava: mudou enquanto o diálogo estava aberto (um aceite, uma
	 * redistribuição, a saída do corretor). O envio (review da #192) e o vínculo (task 75) recusam sem gravar;
	 * a A02 estava velha, relê, e o Gerente decide de novo.
	 */
	| 'RESPONSAVEL_MUDOU'
