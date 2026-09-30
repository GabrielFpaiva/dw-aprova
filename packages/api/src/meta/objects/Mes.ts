import type { DomainErrors } from '@meta/errors'
import { BaseError } from '@shared/types/BaseError'

const FORMATO = /^(\d{4})-(0[1-9]|1[0-2])$/

/**
 * Fortaleza não tem horário de verão desde 2012: o fuso é -03:00 o ano inteiro (o mesmo de
 * `mesCivil`, nas leituras do Hub).
 */
const FUSO = '-03:00'
const FUSO_MS = 3 * 60 * 60 * 1000

/**
 * Um mês civil do negócio, `AAAA-MM`: o da meta (task 73), o da rota e o da tela. O corte é o de
 * Fortaleza — a venda assinada às 23h do dia 30 é do mês 30, embora em UTC já seja o dia seguinte.
 */
export class Mes {
	private constructor(
		readonly ano: number,
		/** 1 a 12. */
		readonly numero: number,
	) {}

	static ehValido(texto: string): boolean {
		return FORMATO.test(texto)
	}

	static de(texto: string): Mes {
		const partes = FORMATO.exec(texto)
		if (!partes) throw new BaseError<DomainErrors>('MES_INVALIDO', { texto })
		return new Mes(Number(partes[1]), Number(partes[2]))
	}

	/** O mês de Fortaleza que contém o instante. */
	static doInstante(instante: Date): Mes {
		const local = new Date(instante.getTime() - FUSO_MS)
		return new Mes(local.getUTCFullYear(), local.getUTCMonth() + 1)
	}

	get texto(): string {
		return `${String(this.ano).padStart(4, '0')}-${String(this.numero).padStart(2, '0')}`
	}

	/** Da meia-noite do dia 1º em Fortaleza à do mês seguinte: `[inicio, fim)`. */
	intervalo(): { inicio: Date; fim: Date } {
		return { inicio: this.meiaNoite(), fim: this.seguinte().meiaNoite() }
	}

	anterior(): Mes {
		return this.numero === 1 ? new Mes(this.ano - 1, 12) : new Mes(this.ano, this.numero - 1)
	}

	seguinte(): Mes {
		return this.numero === 12 ? new Mes(this.ano + 1, 1) : new Mes(this.ano, this.numero + 1)
	}

	antesDe(outro: Mes): boolean {
		return this.ano < outro.ano || (this.ano === outro.ano && this.numero < outro.numero)
	}

	private meiaNoite(): Date {
		return new Date(`${this.texto}-01T00:00:00${FUSO}`)
	}
}
