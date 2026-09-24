import { ResultadoConsulta } from '@credito/enums'
import type { DomainErrors } from '@credito/errors'
import { AggregateRoot } from '@shared/entities'
import { CPF, Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

const DIA_MS = 24 * 60 * 60 * 1000

export interface ConsultaSerasaProps {
	id: string
	cpf: string
	resultado: ResultadoConsulta
	consultadaEm: Date
	validaAte: Date
	autorId: string | null
	consentimento: boolean | null
	tentativas: number
	erro: string | null
}

interface Resposta {
	resultado: ResultadoConsulta
	em: Date
	janelaDias: number
	/** Código da falha (`BUREAU_INDISPONIVEL`, `SEM_RESPOSTA`), nunca mensagem crua. */
	erro: string | null
}

/**
 * Uma consulta de crédito de um CPF.
 *
 * `valida_ate` é o fim da janela de reuso. Para `FALHOU` ela é o próprio instante da consulta, e
 * `valeEm` recusa `FALHOU` de qualquer jeito: uma falha reusada travaria o CPF por 30 dias.
 *
 * `autor_id` é quem cadastrou no Hub (nulo no app, onde o autor é a própria pessoa).
 * `consentimento` registra que o corretor confirmou ter a autorização de quem estava na frente
 * dele: `true` no Hub, nulo no app, onde o aceite mora nos termos.
 */
export class ConsultaSerasa extends AggregateRoot {
	private constructor(
		id: Id,
		readonly cpf: CPF,
		private resultadoAtual: ResultadoConsulta,
		private quando: Date,
		private ate: Date,
		readonly autorId: string | null,
		readonly consentimento: boolean | null,
		private vezes: number,
		private falha: string | null,
	) {
		super(id)
	}

	static registrar(
		input: Resposta & { cpf: string; autorId: string | null; consentimento: boolean | null },
	): ConsultaSerasa {
		return new ConsultaSerasa(
			new Id(),
			new CPF(input.cpf),
			input.resultado,
			input.em,
			ConsultaSerasa.fimDaJanela(input),
			input.autorId,
			input.consentimento,
			1,
			input.erro,
		)
	}

	static restore(props: ConsultaSerasaProps): ConsultaSerasa {
		return new ConsultaSerasa(
			new Id(props.id),
			new CPF(props.cpf),
			props.resultado,
			props.consultadaEm,
			props.validaAte,
			props.autorId,
			props.consentimento,
			props.tentativas,
			props.erro,
		)
	}

	get resultado(): ResultadoConsulta {
		return this.resultadoAtual
	}

	get consultadaEm(): Date {
		return this.quando
	}

	get validaAte(): Date {
		return this.ate
	}

	get tentativas(): number {
		return this.vezes
	}

	get erro(): string | null {
		return this.falha
	}

	valeEm(instante: Date): boolean {
		return this.resultadoAtual !== ResultadoConsulta.FALHOU && this.ate.getTime() > instante.getTime()
	}

	/**
	 * Mais uma ida ao bureau para o CPF que ficou sem resposta. Só sobre `FALHOU`: uma consulta
	 * respondida não é reescrita, e o que muda depois dela é consulta nova, fora da janela.
	 */
	registrarTentativa(resposta: Resposta): void {
		if (this.resultadoAtual !== ResultadoConsulta.FALHOU) {
			throw new BaseError<DomainErrors>('CONSULTA_JA_RESPONDIDA')
		}
		this.vezes += 1
		this.resultadoAtual = resposta.resultado
		this.quando = resposta.em
		this.ate = ConsultaSerasa.fimDaJanela(resposta)
		this.falha = resposta.erro
	}

	private static fimDaJanela({ resultado, em, janelaDias }: Resposta): Date {
		if (resultado === ResultadoConsulta.FALHOU) return em
		return new Date(em.getTime() + janelaDias * DIA_MS)
	}
}
