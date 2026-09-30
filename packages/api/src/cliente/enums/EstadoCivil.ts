/**
 * O estado civil que o cliente declara no cadastro (reunião da noite de 29/09, task 57). Substitui a
 * certidão de estado civil como exigência: a certidão virou opcional, e o dado passa a ser declarado.
 */
export enum EstadoCivil {
	SOLTEIRO = 'SOLTEIRO',
	CASADO = 'CASADO',
	UNIAO_ESTAVEL = 'UNIAO_ESTAVEL',
	DIVORCIADO = 'DIVORCIADO',
	VIUVO = 'VIUVO',
}
