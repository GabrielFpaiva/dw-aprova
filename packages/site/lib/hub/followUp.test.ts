import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ErroDaApi } from './api'
import {
	avisoDoCancelamento,
	caminhoDoContato,
	DESFECHOS_DO_CONTATO,
	diaDoContato,
	linhaVelhaDoFollowUp,
	MOTIVOS_DO_FOLLOW_UP,
	mensagemDoErroDoFollowUp,
	motivoDoFollowUp,
	situacaoDoFollowUp,
} from './followUp'

/** Os valores de um `enum` da API (`\tNOME = 'NOME'`), na ordem. */
function doEnum(nome: string): string[] {
	const fonte = readFileSync(
		join(import.meta.dir, '..', '..', '..', 'api', 'src', 'followup', 'enums', 'index.ts'),
		'utf-8',
	)
	const corpo = fonte.slice(fonte.indexOf(`export enum ${nome}`))
	return [...corpo.slice(0, corpo.indexOf('}')).matchAll(/^\t([A-Z_]+) = /gm)].map(m => m[1] as string)
}

describe('hub · follow-up mensal (task 71)', () => {
	it('os motivos e os desfechos são os da API, na mesma ordem', () => {
		expect(MOTIVOS_DO_FOLLOW_UP.map(m => m.valor as string)).toEqual(doEnum('MotivoDoFollowUp'))
		expect(DESFECHOS_DO_CONTATO.map(d => d.valor as string)).toEqual(doEnum('DesfechoDoContato'))
	})

	it('motivo e situação com rótulo; o valor que o site não conhece sai legível e neutro', () => {
		expect(motivoDoFollowUp('CREDITO_CONDICIONADO')).toEqual({ rotulo: 'Crédito condicionado', tom: 'warn' })
		expect(motivoDoFollowUp('DESISTENCIA_POR_MUDANCA')).toEqual({
			rotulo: 'Desistencia por mudanca',
			tom: 'neutro',
		})
		expect(situacaoDoFollowUp('ATRASADO')).toEqual({ rotulo: 'Atrasado', tom: 'danger' })
		expect(situacaoDoFollowUp('ADIADO')).toEqual({ rotulo: 'adiado', tom: 'neutro' })
	})

	it('o dia civil sem fuso: 2026-10-30 é 30/10/2026 em qualquer relógio', () => {
		expect(diaDoContato('2026-10-30')).toBe('30/10/2026')
		expect(caminhoDoContato('abc')).toBe('/follow-ups/abc/contato')
	})

	it('as recusas de linha velha relêem a lista e dizem o que houve; as outras, não', () => {
		for (const codigo of ['FOLLOW_UP_ENCERRADO', 'FOLLOW_UP_RETOMADO', 'FOLLOW_UP_NAO_ENCONTRADO']) {
			const erro = new ErroDaApi(codigo === 'FOLLOW_UP_NAO_ENCONTRADO' ? 404 : 409, codigo)
			expect(linhaVelhaDoFollowUp(erro)).toBe(true)
			expect(mensagemDoErroDoFollowUp(erro)).not.toContain('Tente de novo')
		}
		expect(linhaVelhaDoFollowUp(new ErroDaApi(500, null))).toBe(false)
		expect(mensagemDoErroDoFollowUp(new ErroDaApi(500, null))).toContain('Tente de novo')
	})

	describe('o aviso depois do cancelamento pela parcela', () => {
		it('sem a marca, nada', () => {
			expect(avisoDoCancelamento(false, { etapa: 'CANCELADA' })).toBeNull()
		})
		it('a API nova agendou: aviso verde, com o dia do próximo contato', () => {
			const aviso = avisoDoCancelamento(true, {
				etapa: 'CANCELADA',
				followUpId: 'f',
				followUpNovo: true,
				proximoContatoEm: '2026-10-30',
			})
			expect(aviso?.tom).toBe('ok')
			expect(aviso?.texto).toContain('30/10/2026')
		})
		it('o follow-up que já havia continua com a data dele, e a tela diz essa, não "em 30 dias" (review da #191)', () => {
			const aviso = avisoDoCancelamento(true, {
				etapa: 'CANCELADA',
				followUpId: 'f',
				followUpNovo: false,
				proximoContatoEm: '2026-10-05',
			})
			expect(aviso?.tom).toBe('ok')
			expect(aviso?.texto).toContain('05/10/2026')
			expect(aviso?.texto).toContain('já estava no follow-up')
			expect(aviso?.texto).not.toContain('30 dias')
		})
		it('a resposta com o follow-up mas sem a data: aviso verde, sem inventar prazo', () => {
			const aviso = avisoDoCancelamento(true, { etapa: 'CANCELADA', followUpId: 'f' })
			expect(aviso?.tom).toBe('ok')
			expect(aviso?.texto).not.toContain('30 dias')
		})
		it('a API de antes não conhece o campo: diz que o follow-up não foi agendado', () => {
			const aviso = avisoDoCancelamento(true, { etapa: 'CANCELADA', processoEncerradoId: null })
			expect(aviso?.tom).toBe('falha')
			expect(aviso?.texto).toContain('não foi agendado')
		})
	})
})
