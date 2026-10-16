import type { CanalDoCodigo } from '@identificacao/enums'

/** Por onde o código sai. Uma implementação por canal; o SMS entra como outra, escolhida pelo `canal` do desafio. */
export abstract class EnvioDeCodigo {
	abstract enviar(canal: CanalDoCodigo, destino: string, codigo: string): Promise<void>
}
