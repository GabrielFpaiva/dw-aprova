import { BaseError } from '@shared/types/BaseError'
import type { DomainErrors } from '../errors'

/** Os prazos da `G05` que alguma regra lê — os únicos editáveis. */
export interface Prazos {
	leadSemContatoDias: number
	processoParadoDias: number
	clienteSemContatoDias: number
	/** Até quando o corretor alcança os documentos depois do fim da negociação (LGPD, B09). */
	acessoAposFimDias: number
}

export const CAMPOS_DOS_PRAZOS = [
	'leadSemContatoDias',
	'processoParadoDias',
	'clienteSemContatoDias',
	'acessoAposFimDias',
] as const

/** Os padrões da tela `G05` no pen, que valem enquanto ninguém salvou a tela. */
export const PRAZOS_PADRAO: Prazos = {
	leadSemContatoDias: 2,
	processoParadoDias: 10,
	clienteSemContatoDias: 7,
	acessoAposFimDias: 30,
}

/** O mesmo intervalo do `CHECK` das migrations 0023 e 0024. */
export const PRAZO_MINIMO_DIAS = 1
export const PRAZO_MAXIMO_DIAS = 365

/**
 * `evento_auditoria.entidade_id` é `uuid not null`, e a linha única da tabela tem `id = 1`
 * (smallint). Trocar o id por uuid mexeria na migration 0017 e no `CHECK` da linha única para
 * ganhar nada — então o evento aponta para este uuid fixo, que só existe para isso.
 */
export const REGRA_OPERACIONAL_ID = '00000000-0000-4000-8000-000000000001'

export interface Mudanca {
	antes: Partial<Prazos>
	depois: Partial<Prazos>
}

interface Props {
	prazos: Prazos
	atualizadaEm: Date | null
	atualizadaPor: string | null
}

/**
 * A regra da imobiliária inteira. Só valida e diz o que mudou; quem decide se o Salvar chegou
 * atrasado (outro administrador salvou no meio) é o usecase, que é quem enxerga o banco.
 */
export class RegraOperacional {
	private constructor(private props: Props) {}

	static padrao(): RegraOperacional {
		return new RegraOperacional({ prazos: { ...PRAZOS_PADRAO }, atualizadaEm: null, atualizadaPor: null })
	}

	static restaurar(props: Props): RegraOperacional {
		return new RegraOperacional({ ...props, prazos: { ...props.prazos } })
	}

	get prazos(): Prazos {
		return { ...this.props.prazos }
	}

	get atualizadaEm(): Date | null {
		return this.props.atualizadaEm
	}

	get atualizadaPor(): string | null {
		return this.props.atualizadaPor
	}

	/**
	 * Troca os prazos e devolve só o que mudou, no formato do evento de auditoria. Salvar sem
	 * mudança é recusado: o `Handler` de um usecase que `registra` não termina sem evento, e evento
	 * de "mudou nada" é ruído na A12.
	 */
	alterar(novos: Prazos, por: string, em: Date): Mudanca {
		for (const campo of CAMPOS_DOS_PRAZOS) {
			const valor = novos[campo]
			if (!Number.isInteger(valor) || valor < PRAZO_MINIMO_DIAS || valor > PRAZO_MAXIMO_DIAS) {
				throw new BaseError<DomainErrors>('REGRA_FORA_DO_INTERVALO', { campo, valor })
			}
		}

		const antes: Partial<Prazos> = {}
		const depois: Partial<Prazos> = {}
		for (const campo of CAMPOS_DOS_PRAZOS) {
			if (novos[campo] !== this.props.prazos[campo]) {
				antes[campo] = this.props.prazos[campo]
				depois[campo] = novos[campo]
			}
		}
		if (Object.keys(depois).length === 0) throw new BaseError<DomainErrors>('REGRAS_SEM_MUDANCA')

		this.props = { prazos: { ...novos }, atualizadaEm: em, atualizadaPor: por }
		return { antes, depois }
	}
}
