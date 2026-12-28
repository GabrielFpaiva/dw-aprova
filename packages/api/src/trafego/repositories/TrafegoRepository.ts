import type { Mes } from '@meta/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { FatosDoTrafego } from '@trafego/objects'
import type { LeituraDaMeta } from './LeitorDeAnuncios'

export abstract class TrafegoRepository {
	abstract ultimaLeitura(): Promise<Date | null>
	/** Troca o gasto de `desde` em diante pelo da leitura; o de antes fica. */
	abstract guardar(leitura: LeituraDaMeta, desde: string, em: Date, tx: Transaction): Promise<void>
	/** Os fatos do mês. Visitas e contratos são os de quem chegou nele, contados até hoje. */
	abstract fatos(mes: Mes): Promise<FatosDoTrafego>
}
