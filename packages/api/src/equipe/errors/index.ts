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
	| 'DESTINO_INVALIDO'
	| 'ORIGEM_INVALIDA'
	| 'CARTEIRA_SEM_DESTINO'
	/** O correspondente com processo aberto só sai passando os processos a outro (anexo B, item 43). */
	| 'PROCESSOS_SEM_DESTINO'
	/** O convite foi gravado, mas o e-mail não saiu: a tela manda reenviar pela linha dele. */
	| 'EMAIL_DO_CONVITE_FALHOU'
	| 'CARTEIRA_NAO_VAZIA'
	/** O correspondente com processo aberto só troca de papel depois de passá-los adiante (task 69). */
	| 'PROCESSOS_NAO_VAZIOS'
