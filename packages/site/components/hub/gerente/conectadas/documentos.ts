/** O nome de cada `TipoDocumento` da API, como o pen escreve. */
export const NOME_DO_DOCUMENTO: Record<string, string> = {
	RG_CPF: 'Documento de identidade (RG, CPF ou carteira de motorista)',
	COMPROVANTE_RENDA: 'Comprovante de renda',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
	CERTIDAO_ESTADO_CIVIL: 'Certidão de estado civil',
	CERTIDAO_NASCIMENTO: 'Certidão de nascimento',
	EXTRATO_BANCARIO: 'Extrato bancário',
	CONTRACHEQUE: 'Contracheque',
	CARTEIRA_TRABALHO: 'Carteira de trabalho',
	IMPOSTO_RENDA: 'Imposto de renda',
	FGTS: 'FGTS',
	/** Task 89: a tela usa o nome que alguém deu ao documento; este é o de quando ele não está à mão. */
	PERSONALIZADO: 'Documento personalizado',
}
