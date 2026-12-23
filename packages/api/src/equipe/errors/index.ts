/**
 * O que a entidade recusa sozinha, sem consultar nada.
 *
 * `DISPONIBILIDADE_NAO_SE_APLICA` não está no mapa de erros da spec, e é adição consciente:
 * marcar disponibilidade de quem não é correspondente é engano de quem chamou, e aceitar em
 * silêncio esconderia o engano na tela — o administrador acharia que ajustou o rodízio.
 */
export type DomainErrors =
	| 'CODIGO_CORRETOR_INVALIDO'
	| 'CONVITE_EXPIRADO'
	| 'CONVITE_JA_UTILIZADO'
	/** O corretor aceita o convite sem CRECI, WhatsApp e CPF (decisão 15 da reunião de 29/09; informados no aceite desde 06/10). */
	| 'DADOS_DO_CORRETOR_OBRIGATORIOS'
	| 'DADOS_DO_CORRETOR_INVALIDOS'
	| 'DISPONIBILIDADE_NAO_SE_APLICA'
	| 'PAPEL_SEM_USO'
	/** Todo papel informa o WhatsApp no aceite do convite (task 92, reunião de 08/10). */
	| 'WHATSAPP_OBRIGATORIO'
	/** O número sem DDD, ou com dígitos de menos ou de mais (o `TelefoneSchema`). */
	| 'WHATSAPP_INVALIDO'

/**
 * O que só se descobre consultando o banco ou outro serviço.
 *
 * `DESTINO_INVALIDO` também é adição à spec: redistribuir para quem não é correspondente
 * ativo produziria carga que a escolha automática nunca alcança.
 */
export type ApplicationErrors =
	| 'USUARIO_NAO_ENCONTRADO'
	| 'CONVITE_NAO_ENCONTRADO'
	| 'EMAIL_JA_CONVIDADO'
	| 'EMAIL_JA_CADASTRADO'
	| 'SEM_CORRESPONDENTE_DISPONIVEL'
	| 'ULTIMO_GERENTE'
	| 'NAO_PODE_DESATIVAR_A_SI_MESMO'
	| 'PROCESSO_NAO_ENCONTRADO'
	/**
	 * Revisão da #441: a tela mandou o correspondente que via (`correspondenteEsperadoId`) e o de agora é outro. A
	 * atribuição de uma tela velha trocava quem outra pessoa já tinha atribuído. Como o `RESPONSAVEL_MUDOU` do lead (#192).
	 */
	| 'CORRESPONDENTE_MUDOU'
	| 'DESTINO_INVALIDO'
	| 'ORIGEM_INVALIDA'
	| 'CARTEIRA_SEM_DESTINO'
	/** O correspondente com processo aberto só sai passando os processos a outro (anexo B, item 43). */
	| 'PROCESSOS_SEM_DESTINO'
	| 'CARTEIRA_NAO_VAZIA'
	/** O correspondente com processo aberto só troca de papel depois de passá-los adiante (task 69). */
	| 'PROCESSOS_NAO_VAZIOS'
	/** A troca de papel para o que a pessoa já tem (task 25): nada a gravar nem a auditar. */
	| 'PAPEL_SEM_MUDANCA'
	/** Passar os processos pela linha (task 26) de quem não tem nenhum aberto. */
	| 'SEM_PROCESSOS_ABERTOS'
	/** Passar a carteira pela linha (task 26) de quem não tem nada nela, conferido depois da trava. */
	| 'CARTEIRA_VAZIA'
