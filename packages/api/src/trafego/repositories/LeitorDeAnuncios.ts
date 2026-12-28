import type { CatalogoDaMeta } from '@trafego/objects'

export interface LeituraDaMeta extends CatalogoDaMeta {
	/** `dia` é `AAAA-MM-DD`, no fuso da conta de anúncios. */
	gastos: { campanhaId: string; dia: string; centavos: number }[]
}

/**
 * A conta de anúncios da Meta, só para ler (`ads_read`). Traz todas as campanhas e o gasto desde o dia pedido. Ou vem
 * inteira, ou lança: leitura pela metade seria gravada como gasto zero.
 *
 * Só existe o mock: a leitura de verdade entra quando a chave chegar ao cofre (spec da 130.6, "Duas entregas").
 */
export abstract class LeitorDeAnuncios {
	abstract ler(desde: string): Promise<LeituraDaMeta>
}
