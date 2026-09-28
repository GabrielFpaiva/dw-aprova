import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { TipoRetorno } from '../enums'
export interface RetornoCaixaProps {
	id: string
	processoId: string
	tipo: TipoRetorno
	/** Inconformidade que o correspondente passou ao corretor: é a pendência dele até resolver. */
	abrePendencia: boolean
	descricao: string
	recebidoEm: Date
	registradoPor: string
	resolvidoEm: Date | null
	resolvidoPor: string | null
}
export class RetornoCaixa {
	private constructor(private props: RetornoCaixaProps) {}
	static criar(props: Omit<RetornoCaixaProps, 'id' | 'resolvidoEm' | 'resolvidoPor'>): RetornoCaixa {
		return RetornoCaixa.restore({ ...props, id: new Id().value, resolvidoEm: null, resolvidoPor: null })
	}
	static restore(props: RetornoCaixaProps): RetornoCaixa {
		if (
			!Object.values(TipoRetorno).includes(props.tipo) ||
			!props.descricao.trim() ||
			!Number.isFinite(props.recebidoEm.getTime()) ||
			(props.resolvidoEm === null) !== (props.resolvidoPor === null) ||
			(props.tipo === TipoRetorno.CONFORMIDADE && props.abrePendencia) ||
			(!props.abrePendencia && props.resolvidoEm !== null)
		)
			throw new BaseError('RETORNO_NAO_ADMITE_RESOLUCAO')
		new Id(props.id)
		new Id(props.processoId)
		new Id(props.registradoPor)
		if (props.resolvidoPor) new Id(props.resolvidoPor)
		return new RetornoCaixa(structuredClone(props))
	}
	get id() {
		return new Id(this.props.id)
	}
	get abrePendencia() {
		return this.props.abrePendencia
	}
	get resolvidoEm() {
		return this.props.resolvidoEm
	}
	toProps(): RetornoCaixaProps {
		return structuredClone(this.props)
	}
	resolver(usuarioId: string): void {
		if (!this.props.abrePendencia) throw new BaseError('RETORNO_NAO_ADMITE_RESOLUCAO')
		if (this.props.resolvidoEm !== null) throw new BaseError('PENDENCIA_JA_RESOLVIDA')
		this.props.resolvidoPor = new Id(usuarioId).value
		this.props.resolvidoEm = new Date()
	}
}
