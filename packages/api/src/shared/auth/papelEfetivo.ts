import { Papel } from './Papel'

/** O valor do cabeçalho `X-Hub-Modo` com que o site pede o modo corretor da gerente (task 118, passo 3). */
export const MODO_CORRETOR = 'corretor'

/**
 * O papel com que a requisição age. A gerente que pede o modo corretor age como corretor, com o id dela: o `papeis`
 * dos usecases, os escopos e os recortes por carteira a tratam como corretora da própria carteira. Só estreita o que
 * ela vê; de outro papel, o cabeçalho não muda nada.
 */
export function papelEfetivo(
	papelDoBanco: Papel,
	modo: string | undefined,
): { papel: Papel; papelReal?: Papel } {
	if (papelDoBanco === Papel.GERENTE && modo === MODO_CORRETOR)
		return { papel: Papel.CORRETOR, papelReal: Papel.GERENTE }
	return { papel: papelDoBanco }
}
