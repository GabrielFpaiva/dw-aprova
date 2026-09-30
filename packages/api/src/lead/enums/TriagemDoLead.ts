/**
 * O que a triagem apurou do nome da pessoa (task 62, decisão 5 da supertask de 29/09). Não é análise
 * de crédito: é a conversa do Gerente, ou do correspondente a quem ele a delegou, antes de mandar o lead
 * a um corretor. `OUTRO` exige a descrição. O CHECK `lead_triagem_valida` repete a lista no banco.
 */
export enum TriagemDoLead {
	NOME_LIMPO = 'NOME_LIMPO',
	NOME_SUJO = 'NOME_SUJO',
	NOME_LIMPAVEL = 'NOME_LIMPAVEL',
	CARTA_COM_OUTRO_CORRESPONDENTE = 'CARTA_COM_OUTRO_CORRESPONDENTE',
	OUTRO = 'OUTRO',
}
