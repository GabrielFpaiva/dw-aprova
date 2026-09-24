import { ResultadoConsulta } from '@credito/enums'
import type { DomainErrors } from '@credito/errors'
import { TETO_DE_TENTATIVAS } from '@credito/regras'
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
	consentimento: true | null
	tentativas: number
	erro: string | null
}

interface Resposta {
	resultado: ResultadoConsulta
	em: Date
	janelaDias: number
	/**
	 * Código da falha (`BUREAU_INDISPONIVEL`, `SEM_RESPOSTA`), nunca mensagem crua. Só fica gravado
	 * em `FALHOU`: numa resposta do bureau não há falha a explicar.
	 */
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
		private autor: string | null,
		private autorizada: true | null,
		private vezes: number,
		private falha: string | null,
	) {
		super(id)
	}

	static registrar(
		input: Resposta & { cpf: string; autorId: string | null; consentimento: true | null },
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
			ConsultaSerasa.erroDe(input),
		)
	}

	/**
	 * Ressuscita do banco revalidando o que `registrar` e `registrarTentativa` garantem, como o
	 * `Jornada.restore`.
	 *
	 * Sem isto, uma `FALHOU` com `valida_ate` no futuro ou uma resposta com a janela já fechada
	 * entravam caladas, e o erro aparecia como reuso indevido ou como consulta paga de novo.
	 * `consentimento = false` também é recusado: o Hub só grava `true`, e um `false` seria uma
	 * consulta feita sem autorização.
	 */
	static restore(props: ConsultaSerasaProps): ConsultaSerasa {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('CONSULTA_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(ResultadoConsulta).includes(props.resultado)) {
			corromper('resultado desconhecido', props.resultado)
		}
		if (!Number.isInteger(props.tentativas) || props.tentativas < 1) {
			corromper('tentativas precisa ser inteiro >= 1', props.tentativas)
		}
		const falhou = props.resultado === ResultadoConsulta.FALHOU
		if (falhou && props.validaAte.getTime() !== props.consultadaEm.getTime()) {
			corromper('FALHOU não tem janela: valida_ate deve ser consultada_em', props.validaAte)
		}
		if (!falhou && props.validaAte.getTime() <= props.consultadaEm.getTime()) {
			corromper('resposta do bureau com janela vazia', props.validaAte)
		}
		if (props.erro !== null && !falhou) {
			corromper(`${props.resultado} não admite erro`, props.erro)
		}
		if ((props.consentimento as boolean | null) === false) {
			corromper('consentimento só é true ou nulo', props.consentimento)
		}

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

	get autorId(): string | null {
		return this.autor
	}

	get consentimento(): true | null {
		return this.autorizada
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
	 *
	 * Autor e consentimento da nova tentativa substituem os da linha só quando vêm preenchidos. A
	 * `FALHOU` que o app abriu (nulo e nulo) e que um cadastro do Hub do mesmo CPF reconsulta passa
	 * a mostrar o corretor e a autorização que ele confirmou — é a consulta dele que o bureau
	 * responde. Já a rotina, que não tem autor nem consentimento, não apaga o que estava lá.
	 */
	/**
	 * A reconsulta desistiu: `FALHOU` no teto de tentativas. A rotina não volta mais a este CPF, e
	 * é o que deixa o corretor seguir sem a consulta (`AbrirLead`, `LiberarContinuacao`).
	 */
	esgotou(): boolean {
		return this.resultadoAtual === ResultadoConsulta.FALHOU && this.vezes >= TETO_DE_TENTATIVAS
	}

	registrarTentativa(resposta: Resposta & { autorId?: string | null; consentimento?: true | null }): void {
		if (this.resultadoAtual !== ResultadoConsulta.FALHOU) {
			throw new BaseError<DomainErrors>('CONSULTA_JA_RESPONDIDA')
		}
		if (resposta.autorId != null) this.autor = resposta.autorId
		if (resposta.consentimento != null) this.autorizada = resposta.consentimento
		this.vezes += 1
		this.resultadoAtual = resposta.resultado
		this.quando = resposta.em
		this.ate = ConsultaSerasa.fimDaJanela(resposta)
		this.falha = ConsultaSerasa.erroDe(resposta)
	}

	/** Resposta do bureau não carrega erro, mesmo que quem chamou tenha mandado um. */
	private static erroDe({ resultado, erro }: Resposta): string | null {
		return resultado === ResultadoConsulta.FALHOU ? erro : null
	}

	private static fimDaJanela({ resultado, em, janelaDias }: Resposta): Date {
		if (resultado === ResultadoConsulta.FALHOU) return em
		return new Date(em.getTime() + janelaDias * DIA_MS)
	}
}
