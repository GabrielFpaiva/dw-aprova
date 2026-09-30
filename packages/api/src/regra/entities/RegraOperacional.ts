import { percentualNormalizado } from '@shared/objects/Dinheiro'
import { TETO_DE_ARQUIVO_MB } from '@shared/storage/LimitesDocumento'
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

/**
 * Tudo o que a G05 edita: os prazos, em dias, e o tamanho máximo por arquivo, em MB. O limite de
 * arquivo não entra em `Prazos`: não é prazo, não é dia, e tem outro intervalo (1 MB ao teto).
 */
export interface ValoresDaRegra extends Prazos {
	limiteDeArquivoMb: number
	/**
	 * O percentual da comissão sobre o VGV (task 70, decisão 11 da supertask de 29/09): um só para
	 * todos. Texto decimal com duas casas (`"5.00"`); nulo enquanto o Gerente não o definiu, e aí o
	 * contrato assinado fica sem comissão. O contrato grava o que valia na assinatura.
	 */
	comissaoPercentual: string | null
}

/** O tamanho máximo por arquivo que a `G05` mostra no pen enquanto ninguém salvou a tela. */
export const LIMITE_DE_ARQUIVO_PADRAO_MB = 10

export const VALORES_PADRAO: ValoresDaRegra = {
	...PRAZOS_PADRAO,
	limiteDeArquivoMb: LIMITE_DE_ARQUIVO_PADRAO_MB,
	comissaoPercentual: null,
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
	antes: Partial<ValoresDaRegra>
	depois: Partial<ValoresDaRegra>
}

/** Os campos que `alterar` compara para o antes/depois da auditoria. */
const CAMPOS_DA_REGRA = [...CAMPOS_DOS_PRAZOS, 'limiteDeArquivoMb', 'comissaoPercentual'] as const

interface Props {
	prazos: Prazos
	limiteDeArquivoMb: number
	comissaoPercentual: string | null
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
		return new RegraOperacional({
			prazos: { ...PRAZOS_PADRAO },
			limiteDeArquivoMb: LIMITE_DE_ARQUIVO_PADRAO_MB,
			comissaoPercentual: null,
			atualizadaEm: null,
			atualizadaPor: null,
		})
	}

	static restaurar(props: Props): RegraOperacional {
		return new RegraOperacional({ ...props, prazos: { ...props.prazos } })
	}

	get prazos(): Prazos {
		return { ...this.props.prazos }
	}

	get limiteDeArquivoMb(): number {
		return this.props.limiteDeArquivoMb
	}

	get comissaoPercentual(): string | null {
		return this.props.comissaoPercentual
	}

	get atualizadaEm(): Date | null {
		return this.props.atualizadaEm
	}

	get atualizadaPor(): string | null {
		return this.props.atualizadaPor
	}

	/**
	 * Troca os prazos, o limite de arquivo e o percentual da comissão e devolve só o que mudou, no formato do evento de auditoria. Salvar sem
	 * mudança é recusado: o `Handler` de um usecase que `registra` não termina sem evento, e evento
	 * de "mudou nada" é ruído na A12.
	 */
	alterar(recebidos: ValoresDaRegra, por: string, em: Date): Mudanca {
		const novos = { ...recebidos }
		for (const campo of CAMPOS_DOS_PRAZOS) {
			const valor = novos[campo]
			if (!Number.isInteger(valor) || valor < PRAZO_MINIMO_DIAS || valor > PRAZO_MAXIMO_DIAS) {
				throw new BaseError<DomainErrors>('REGRA_FORA_DO_INTERVALO', { campo, valor })
			}
		}

		const limite = novos.limiteDeArquivoMb
		if (!Number.isInteger(limite) || limite < 1 || limite > TETO_DE_ARQUIVO_MB) {
			throw new BaseError<DomainErrors>('REGRA_FORA_DO_INTERVALO', {
				campo: 'limiteDeArquivoMb',
				valor: limite,
			})
		}

		const bruto = novos.comissaoPercentual
		const comissaoPercentual = bruto === null ? null : percentualNormalizado(bruto)
		if (bruto !== null && comissaoPercentual === null) {
			throw new BaseError<DomainErrors>('REGRA_FORA_DO_INTERVALO', {
				campo: 'comissaoPercentual',
				valor: bruto,
			})
		}
		novos.comissaoPercentual = comissaoPercentual

		const atuais: ValoresDaRegra = {
			...this.props.prazos,
			limiteDeArquivoMb: this.props.limiteDeArquivoMb,
			comissaoPercentual: this.props.comissaoPercentual,
		}
		const antes: Partial<ValoresDaRegra> = {}
		const depois: Partial<ValoresDaRegra> = {}
		for (const campo of CAMPOS_DA_REGRA) {
			if (novos[campo] !== atuais[campo]) {
				Object.assign(antes, { [campo]: atuais[campo] })
				Object.assign(depois, { [campo]: novos[campo] })
			}
		}
		if (Object.keys(depois).length === 0) throw new BaseError<DomainErrors>('REGRAS_SEM_MUDANCA')

		const { limiteDeArquivoMb, comissaoPercentual: percentual, ...prazos } = novos
		this.props = {
			prazos,
			limiteDeArquivoMb,
			comissaoPercentual: percentual,
			atualizadaEm: em,
			atualizadaPor: por,
		}
		return { antes, depois }
	}
}
