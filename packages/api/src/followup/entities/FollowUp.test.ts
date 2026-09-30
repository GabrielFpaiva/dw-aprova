import { describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import type { BaseError } from '@shared/types/BaseError'
import {
	DesfechoDoContato,
	EncerramentoDoFollowUp,
	EstadoDoFollowUp as Estado,
	MotivoDoFollowUp as Motivo,
} from '../enums'
import { FollowUp, type FollowUpProps } from './FollowUp'

/** 30/09 às 22 h em Fortaleza: já é 01/10 em UTC, e o dia do negócio ainda é 30/09. */
const AGORA = new Date('2026-10-01T01:00:00.000Z')
const DEPOIS = new Date('2026-10-31T15:00:00.000Z')

const erro = (fn: () => unknown): string => {
	try {
		fn()
	} catch (e) {
		return (e as BaseError<string>).code
	}
	throw new Error('esperava erro, e nada foi lançado')
}

const doCredito = (motivo = Motivo.CREDITO_RECUSADO) =>
	FollowUp.agendar(
		{ clienteId: randomUUID(), negociacaoId: randomUUID(), processoId: randomUUID(), motivo },
		AGORA,
	)

describe('FollowUp', () => {
	it('nasce ativo, com o próximo contato 30 dias depois do dia do negócio (não do dia UTC)', () => {
		const f = doCredito()

		expect(f.estado).toBe(Estado.ATIVO)
		expect(f.toProps()).toMatchObject({
			proximoContatoEm: '2026-10-30',
			contatos: 0,
			ultimoContatoEm: null,
			avisadoPara: null,
			encerramento: null,
			encerradoEm: null,
		})
	})

	it('o do crédito exige o processo; a desistência pela parcela não tem processo', () => {
		const base = { clienteId: randomUUID(), negociacaoId: randomUUID() }
		expect(
			erro(() => FollowUp.agendar({ ...base, processoId: null, motivo: Motivo.CREDITO_CONDICIONADO }, AGORA)),
		).toBe('FOLLOW_UP_CORROMPIDO')
		expect(
			erro(() =>
				FollowUp.agendar(
					{ ...base, processoId: randomUUID(), motivo: Motivo.DESISTENCIA_PELA_PARCELA },
					AGORA,
				),
			),
		).toBe('FOLLOW_UP_CORROMPIDO')
		const parcela = FollowUp.agendar(
			{ ...base, processoId: null, motivo: Motivo.DESISTENCIA_PELA_PARCELA },
			AGORA,
		)
		expect(parcela.motivo).toBe(Motivo.DESISTENCIA_PELA_PARCELA)
	})

	it('vence no dia do próximo contato, e pede aviso uma vez por data', () => {
		const f = doCredito()

		expect(f.vencido('2026-10-29')).toBe(false)
		expect(f.vencido('2026-10-30')).toBe(true)
		expect(f.vencido('2026-11-02')).toBe(true)
		expect(f.precisaDeAviso('2026-10-30')).toBe(true)

		f.marcarAvisado()
		expect(f.precisaDeAviso('2026-10-30')).toBe(false)
		expect(f.precisaDeAviso('2026-11-02')).toBe(false)
	})

	it('o contato agenda o próximo a 30 dias do dia do contato, e o aviso volta a valer para a data nova', () => {
		const f = doCredito()
		f.marcarAvisado()

		f.registrarContato(DesfechoDoContato.PROXIMO, DEPOIS)

		expect(f.toProps()).toMatchObject({
			estado: Estado.ATIVO,
			proximoContatoEm: '2026-11-30',
			contatos: 1,
			ultimoContatoEm: DEPOIS,
		})
		expect(f.precisaDeAviso('2026-11-30')).toBe(true)
	})

	it('o contato antes do dia também reagenda a partir de hoje', () => {
		const f = doCredito()
		f.registrarContato(DesfechoDoContato.PROXIMO, new Date('2026-10-10T12:00:00.000Z'))
		expect(f.toProps().proximoContatoEm).toBe('2026-11-09')
	})

	it('sem interesse e retomou encerram, com o contato contado', () => {
		for (const [desfecho, encerramento] of [
			[DesfechoDoContato.SEM_INTERESSE, EncerramentoDoFollowUp.SEM_INTERESSE],
			[DesfechoDoContato.RETOMOU, EncerramentoDoFollowUp.RETOMOU],
		] as const) {
			const f = doCredito()
			f.registrarContato(desfecho, DEPOIS)
			expect(f.toProps()).toMatchObject({
				estado: Estado.ENCERRADO,
				encerramento,
				encerradoEm: DEPOIS,
				contatos: 1,
			})
			expect(f.vencido('2099-01-01')).toBe(false)
			expect(f.precisaDeAviso('2099-01-01')).toBe(false)
		}
	})

	it('encerrado não aceita contato nem outro encerramento', () => {
		const f = doCredito()
		f.encerrar(EncerramentoDoFollowUp.RETOMOU, DEPOIS)

		expect(f.toProps()).toMatchObject({ estado: Estado.ENCERRADO, contatos: 0 })
		expect(erro(() => f.registrarContato(DesfechoDoContato.PROXIMO, DEPOIS))).toBe('FOLLOW_UP_ENCERRADO')
		expect(erro(() => f.encerrar(EncerramentoDoFollowUp.SEM_INTERESSE, DEPOIS))).toBe('FOLLOW_UP_ENCERRADO')
	})

	describe('restore recusa o que o CHECK recusa', () => {
		const valido = (): FollowUpProps => doCredito().toProps()
		const casos: [string, Partial<FollowUpProps>][] = [
			['encerrado sem data', { estado: Estado.ENCERRADO, encerramento: EncerramentoDoFollowUp.RETOMOU }],
			['ativo com encerramento', { encerramento: EncerramentoDoFollowUp.RETOMOU }],
			['contato sem data', { contatos: 1 }],
			['data de contato sem contato', { ultimoContatoEm: AGORA }],
			['dia inexistente', { proximoContatoEm: '2026-02-30' }],
			['motivo desconhecido', { motivo: 'OUTRO' as Motivo }],
		]
		for (const [nome, troca] of casos) {
			it(nome, () => {
				expect(erro(() => FollowUp.restore({ ...valido(), ...troca }))).toBe('FOLLOW_UP_CORROMPIDO')
			})
		}
	})
})
