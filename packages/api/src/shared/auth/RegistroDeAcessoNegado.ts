export interface AcessoNegado {
	readonly usuarioId: string
	readonly papel: string
	readonly usecase: string
}

/**
 * O rastro de cada vez que o `Handler` recusou um papel.
 *
 * Append-only, no mesmo molde de `RedistribuicaoRepository`: é o que sustenta o aviso da
 * tela 05 ("Sem permissão") de que a tentativa fica registrada. `EventoAuditoria` — o
 * agregado consultável — é de outra sprint; isto é o rastro concreto por enquanto.
 *
 * Só a rota HTTP escreve aqui, e não o `Handler`: um usecase chamando outro internamente (o
 * caminho de `EscolherCorrespondente`, por exemplo) não é uma pessoa tentando entrar onde
 * não pode, então não é o que a tela 05 promete auditar.
 */
export abstract class RegistroDeAcessoNegado {
	abstract registrar(input: AcessoNegado): Promise<void>
}
