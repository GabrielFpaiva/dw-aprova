import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
export interface ValoresSimulacao {
	valorUnidade: string
	rendaConsiderada: string
	entrada: string
	subsidio: string
	fgts: string
	valorFinanciado: string
	prazoMeses: number
	parcelaEstimada: string
}
export interface SimulacaoProps extends ValoresSimulacao {
	id: string
	processoId: string
	registradaPor: string
	registradaEm: Date
}
export class Simulacao {
	private constructor(private readonly props: SimulacaoProps) {}
	static criar(props: ValoresSimulacao & { processoId: string; registradaPor: string }): Simulacao {
		return Simulacao.restore({ ...props, id: new Id().value, registradaEm: new Date() })
	}
	static restore(props: SimulacaoProps): Simulacao {
		const copia = structuredClone(props)
		for (const campo of [
			'valorUnidade',
			'rendaConsiderada',
			'entrada',
			'subsidio',
			'fgts',
			'valorFinanciado',
			'parcelaEstimada',
		] as const) {
			const valor = copia[campo]
			if (
				!/^\d{1,10}(\.\d{1,2})?$/.test(valor) ||
				(['valorFinanciado', 'parcelaEstimada'].includes(campo) && Number(valor) <= 0)
			)
				throw new BaseError('SIMULACAO_INVALIDA', { campo, valor })
			copia[campo] = Number(valor).toFixed(2)
		}
		if (!Number.isInteger(props.prazoMeses) || props.prazoMeses < 1 || props.prazoMeses > 420)
			throw new BaseError('SIMULACAO_INVALIDA', { campo: 'prazoMeses' })
		new Id(props.id)
		new Id(props.processoId)
		new Id(props.registradaPor)
		return new Simulacao(copia)
	}
	get id() {
		return new Id(this.props.id)
	}
	get valorFinanciado() {
		return this.props.valorFinanciado
	}
	toProps(): SimulacaoProps {
		return structuredClone(this.props)
	}
}
