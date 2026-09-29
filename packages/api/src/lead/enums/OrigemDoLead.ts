/**
 * De onde o lead veio, escolhido no "Novo lead" do Hub (decisão do Gabriel, 30/09). Opcional: o
 * corretor nem sempre sabe. Lista fechada para dar para contar por canal depois; o CHECK
 * `lead_origem_valida` repete a lista no banco.
 */
export enum OrigemDoLead {
	INDICACAO = 'INDICACAO',
	PLANTAO_LOJA = 'PLANTAO_LOJA',
	INSTAGRAM = 'INSTAGRAM',
	FACEBOOK = 'FACEBOOK',
	WHATSAPP = 'WHATSAPP',
	SITE = 'SITE',
	OUTRO = 'OUTRO',
}
