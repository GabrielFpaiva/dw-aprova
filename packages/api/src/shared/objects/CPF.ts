import { z } from 'zod'
import { BaseValueObject } from './BaseValueObject'

const digitosDe = (valor: string): number[] => [...valor.replace(/\D/g, '')].map(Number)

const digitoVerificador = (digitos: number[], pesoInicial: number): number => {
	let soma = 0
	for (let i = 0; i < digitos.length; i++) {
		soma += (digitos[i] ?? 0) * (pesoInicial - i)
	}
	const resto = (soma * 10) % 11
	return resto === 10 ? 0 : resto
}

export const CPFSchema = z
	.string()
	.transform(v => v.replace(/\D/g, ''))
	.refine(v => CPF.isValid(v))

export class CPF extends BaseValueObject<typeof CPFSchema> {
	constructor(value: string) {
		super(value, CPFSchema, 'CPF_INVALIDO')
	}

	static isValid(value: string): boolean {
		const digitos = digitosDe(value)
		if (digitos.length !== 11) return false
		if (digitos.every(d => d === digitos[0])) return false
		if (digitoVerificador(digitos.slice(0, 9), 10) !== digitos[9]) return false
		if (digitoVerificador(digitos.slice(0, 10), 11) !== digitos[10]) return false
		return true
	}
}
