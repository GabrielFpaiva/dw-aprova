import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ConsultaCreditoProvider, type VeredictoDoBureau } from './ConsultaCreditoProvider'
import type { CreditoErrors } from './CreditoErrors'

const CENARIOS = ['LIBERA', 'BLOQUEIA', 'FALHA', 'SEM_RESPOSTA'] as const
export type CenarioDoMock = (typeof CENARIOS)[number]

function lerCenario(valor: string | undefined): CenarioDoMock {
	if (valor === undefined || valor === '') return 'LIBERA'
	if ((CENARIOS as readonly string[]).includes(valor)) return valor as CenarioDoMock
	throw new Error(`CONSULTA_CREDITO_CENARIO desconhecido: ${valor} (use ${CENARIOS.join(', ')})`)
}

/**
 * O bureau de mentira. O cenário vem de `CONSULTA_CREDITO_CENARIO` (padrão `LIBERA`), para
 * exercitar o app e o Hub à mão, e os testes o trocam direto no campo.
 *
 * `SEM_RESPOSTA` nunca resolve: é o que prova o teto de tempo do `ConsultarCredito`.
 */
@injectable()
export class MockConsultaCreditoProvider extends ConsultaCreditoProvider {
	readonly configurado = true
	cenario: CenarioDoMock = lerCenario(process.env.CONSULTA_CREDITO_CENARIO)
	readonly consultados: string[] = []

	async consultar(cpf: string): Promise<VeredictoDoBureau> {
		this.consultados.push(cpf)
		switch (this.cenario) {
			case 'LIBERA':
				return 'LIBERADO'
			case 'BLOQUEIA':
				return 'BLOQUEADO'
			case 'FALHA':
				throw new BaseError<CreditoErrors>('BUREAU_INDISPONIVEL', { cenario: 'FALHA' })
			case 'SEM_RESPOSTA':
				return new Promise<never>(() => {})
		}
	}
}
