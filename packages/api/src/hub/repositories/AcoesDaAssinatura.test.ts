import { describe, expect, it } from 'bun:test'
import { acoesDaAssinatura } from './DrizzleLeiturasDoCorrespondente'
import { acoesDoCorretor } from './DrizzleLeiturasDoCorretor'
import type { AssinaturaLida } from './LeiturasDoHub'

const ontem = new Date(Date.now() - 86_400_000)
const semMarcos: AssinaturaLida = {
	aceiteEm: null,
	formularioEm: null,
	formularioPor: null,
	entrevistaEm: null,
	assinadoEm: null,
	pedeEntrevista: false,
}
const aceito = { ...semMarcos, aceiteEm: ontem }

describe('a etapa de assinatura nas telas (task 03)', () => {
	describe('C02 · o que o correspondente pode fazer', () => {
		it('depois do aceite: liberar o formulário e refazer a simulação; o envio espera o assinado', () => {
			expect(acoesDaAssinatura(aceito)).toEqual(['CADASTRAR_SIMULACAO', 'LIBERAR_FORMULARIO'])
		})

		it('com o formulário liberado: trocá-lo ou registrar o assinado', () => {
			expect(acoesDaAssinatura({ ...aceito, formularioEm: ontem })).toEqual([
				'CADASTRAR_SIMULACAO',
				'LIBERAR_FORMULARIO',
				'REGISTRAR_ASSINADO_RECEBIDO',
			])
		})

		it('com o assinado recebido: o envio, e o formulário não se troca mais', () => {
			expect(acoesDaAssinatura({ ...aceito, formularioEm: ontem, assinadoEm: ontem })).toEqual([
				'CADASTRAR_SIMULACAO',
				'REGISTRAR_ENVIO',
			])
		})

		it('o processo de antes da task, sem aceite gravado, segue enviando como antes', () => {
			expect(acoesDaAssinatura(semMarcos)).toContain('REGISTRAR_ENVIO')
		})
	})

	describe('B08 · o que o corretor pode fazer', () => {
		it('baixa o formulário só depois de liberado', () => {
			expect(acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', aceito)).toEqual([
				'CADASTRAR_SIMULACAO',
			])
			expect(
				acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', {
					...aceito,
					formularioEm: ontem,
				}),
			).toContain('BAIXAR_FORMULARIO')
		})

		it('registra a entrevista só com renda informal, e uma vez', () => {
			const informal = { ...aceito, pedeEntrevista: true }
			expect(acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', informal)).toContain(
				'REGISTRAR_ENTREVISTA',
			)
			expect(acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', aceito)).not.toContain(
				'REGISTRAR_ENTREVISTA',
			)
			expect(
				acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', {
					...informal,
					entrevistaEm: ontem,
				}),
			).not.toContain('REGISTRAR_ENTREVISTA')
		})

		it('fora da etapa de assinatura, e com a negociação encerrada, nada dos marcos', () => {
			const tudo = { ...aceito, formularioEm: ontem, pedeEntrevista: true }
			expect(acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'DOCUMENTACAO_ENVIADA', tudo)).toEqual([])
			expect(acoesDoCorretor('CANCELADA', 'AGUARDANDO_ASSINATURA', tudo)).toEqual([])
		})
	})
})
