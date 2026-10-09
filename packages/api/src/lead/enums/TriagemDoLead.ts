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

/**
 * A triagem que fecha o assunto: o botão "Triar" some da A02 depois dela (alterações de 06/10). O
 * `NOME_LIMPAVEL` ("Pendente" na tela desde a task 94) e o "Outro" ficam abertos, para dizer depois que o
 * nome limpou ou o que era o outro.
 */
export const triagemEncerrada = (triagem: TriagemDoLead | null): boolean =>
	triagem === TriagemDoLead.NOME_LIMPO ||
	triagem === TriagemDoLead.NOME_SUJO ||
	triagem === TriagemDoLead.CARTA_COM_OUTRO_CORRESPONDENTE
