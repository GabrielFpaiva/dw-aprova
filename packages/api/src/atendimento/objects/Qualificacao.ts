import type { DomainErrors } from '@atendimento/errors'
import { MAIOR_RENDA_EM_CENTAVOS } from '@cliente/objects'
import { TelefoneComDdiSchema } from '@shared/objects/Telefone'
import { BaseError } from '@shared/types/BaseError'

/**
 * Teto do Minha Casa Minha Vida (D-18): R$ 13.000 de renda familiar bruta mensal, área urbana. Art. 1º da Portaria
 * MCID 333, de 30/03/2026 (DOU de 01/04/2026), lida em 03/12/2026. Acima dele a conversa ainda vira lead, com aviso.
 */
export const TETO_DO_MCMV_EM_CENTAVOS = 1_300_000

/** O tamanho da `observacao` do lead, onde o resumo entra. */
const TAMANHO_DO_RESUMO = 500
const TAMANHO_DO_NOME = 120
const TAMANHO_DO_INTERESSE = 1000

export interface QualificacaoProps {
	rendaCentavos: number | null
	fgts: boolean | null
	carteiraAssinada: boolean | null
	restricaoNoNome: boolean | null
	nome: string | null
	telefone: string | null
	/** Em texto livre ("2 quartos em Mangabeira"). Não é exigido para entregar o lead. */
	interesse: string | null
}

export type CampoDaQualificacao = Exclude<keyof QualificacaoProps, 'interesse'>

/** Na ordem em que vale perguntar. */
const EXIGIDOS: readonly CampoDaQualificacao[] = [
	'rendaCentavos',
	'carteiraAssinada',
	'fgts',
	'restricaoNoNome',
	'nome',
	'telefone',
]

const VAZIA: QualificacaoProps = {
	rendaCentavos: null,
	fgts: null,
	carteiraAssinada: null,
	restricaoNoNome: null,
	nome: null,
	telefone: null,
	interesse: null,
}

const invalida = (campo: string): never => {
	throw new BaseError<DomainErrors>('QUALIFICACAO_INVALIDA', { campo })
}

const texto = (valor: string | null, campo: string, maximo: number): string | null => {
	const aparado = valor?.trim() || null
	if (aparado !== null && aparado.length > maximo) invalida(campo)
	return aparado
}

/** Confere cada campo e normaliza; o telefone sai com DDD e sem DDI. */
const validar = (props: QualificacaoProps): QualificacaoProps => {
	const { rendaCentavos: renda, telefone } = props
	if (renda !== null && !(Number.isInteger(renda) && renda > 0 && renda <= MAIOR_RENDA_EM_CENTAVOS)) {
		invalida('rendaCentavos')
	}
	const telefoneLido = telefone?.trim() ? TelefoneComDdiSchema.safeParse(telefone) : null
	if (telefoneLido && !telefoneLido.success) invalida('telefone')
	return {
		...props,
		nome: texto(props.nome, 'nome', TAMANHO_DO_NOME),
		interesse: texto(props.interesse, 'interesse', TAMANHO_DO_INTERESSE),
		telefone: telefoneLido?.data ?? null,
	}
}

export const reais = (centavos: number) =>
	`R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: centavos % 100 ? 2 : 0 })}`

/** O que a pessoa já disse ao bot. Imutável: `com` devolve outra. */
export class Qualificacao {
	private constructor(private readonly dados: QualificacaoProps) {}

	static vazia(): Qualificacao {
		return new Qualificacao(VAZIA)
	}

	static restore(props: QualificacaoProps): Qualificacao {
		return new Qualificacao(validar(props))
	}

	/** Junta o que chegou agora. Nulo ou ausente não apaga o que já foi dito. */
	com(parcial: Partial<QualificacaoProps>): Qualificacao {
		const novos = Object.fromEntries(
			Object.entries(parcial).filter(([, valor]) => valor !== null && valor !== undefined),
		)
		const juntos = validar({ ...this.dados, ...novos })
		// texto em branco que chegou agora não apaga o que já estava
		for (const campo of ['nome', 'telefone', 'interesse'] as const) juntos[campo] ??= this.dados[campo]
		return new Qualificacao(juntos)
	}

	faltando(): CampoDaQualificacao[] {
		return EXIGIDOS.filter(campo => this.dados[campo] === null)
	}

	get completa(): boolean {
		return this.faltando().length === 0
	}

	get acimaDoTeto(): boolean {
		return this.dados.rendaCentavos !== null && this.dados.rendaCentavos > TETO_DO_MCMV_EM_CENTAVOS
	}

	/** A qualificação na `observacao` do lead (D-6): "Renda R$ 2.800, carteira assinada, tem FGTS, sem restrição. Quer …". */
	resumo(): string {
		const { rendaCentavos: renda, carteiraAssinada, fgts, restricaoNoNome, interesse } = this.dados
		const partes = [
			renda === null
				? null
				: this.acimaDoTeto
					? `Renda acima do MCMV (${reais(renda)})`
					: `Renda ${reais(renda)}`,
			carteiraAssinada === null ? null : carteiraAssinada ? 'carteira assinada' : 'sem carteira assinada',
			fgts === null ? null : fgts ? 'tem FGTS' : 'sem FGTS',
			restricaoNoNome === null ? null : restricaoNoNome ? 'com restrição no nome' : 'sem restrição',
		].filter(parte => parte !== null)
		const frases = [
			partes.length ? `${partes.join(', ')}.` : null,
			interesse ? `Quer ${interesse.replace(/\.+$/, '')}.` : null,
		]
		const resumo = frases.filter(Boolean).join(' ')
		return resumo.length > TAMANHO_DO_RESUMO ? `${resumo.slice(0, TAMANHO_DO_RESUMO - 1)}…` : resumo
	}

	get rendaCentavos() {
		return this.dados.rendaCentavos
	}
	get fgts() {
		return this.dados.fgts
	}
	get carteiraAssinada() {
		return this.dados.carteiraAssinada
	}
	get restricaoNoNome() {
		return this.dados.restricaoNoNome
	}
	get nome() {
		return this.dados.nome
	}
	get telefone() {
		return this.dados.telefone
	}
	get interesse() {
		return this.dados.interesse
	}

	props(): QualificacaoProps {
		return { ...this.dados }
	}
}
