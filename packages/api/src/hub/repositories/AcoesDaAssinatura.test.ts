import { describe, expect, it } from 'bun:test'
import { acoesDaAssinatura, comOAssinado } from './DrizzleLeiturasDoCorrespondente'
import { acoesDoCorretor } from './DrizzleLeiturasDoCorretor'
import type { AssinaturaLida } from './LeiturasDoHub'

const ontem = new Date(Date.now() - 86_400_000)
const semMarcos: AssinaturaLida = {
	aceiteEm: null,
	formularioEm: null,
	formularioPor: null,
	entrevistaEm: null,
	assinadoEm: null,
	assinadoComArquivo: false,
	pedeEntrevista: false,
}
const aceito = { ...semMarcos, aceiteEm: ontem }

describe('a etapa de assinatura nas telas (task 03)', () => {
	describe('C02 · o que o correspondente pode fazer', () => {
		/**
		 * Task 87 (08/10): depois do aceite o "Cadastrar nova simulação" sai, e a volta à simulação é o
		 * "Refazer simulação", escondido na C02.
		 */
		it('depois do aceite: liberar o formulário e refazer a simulação; o envio espera o assinado', () => {
			expect(acoesDaAssinatura(aceito)).toEqual(['LIBERAR_FORMULARIO', 'REFAZER_SIMULACAO'])
			expect(acoesDaAssinatura(aceito)).not.toContain('CADASTRAR_SIMULACAO')
		})

		it('com o formulário liberado: trocá-lo ou registrar o assinado', () => {
			expect(acoesDaAssinatura({ ...aceito, formularioEm: ontem })).toEqual([
				'LIBERAR_FORMULARIO',
				'REGISTRAR_ASSINADO_RECEBIDO',
				'REFAZER_SIMULACAO',
			])
		})

		it('com o assinado recebido: o envio, e o formulário não se troca mais', () => {
			expect(acoesDaAssinatura({ ...aceito, formularioEm: ontem, assinadoEm: ontem })).toEqual([
				'REGISTRAR_ENVIO',
				'REFAZER_SIMULACAO',
			])
		})

		it('o processo de antes da task, sem aceite gravado, segue enviando como antes', () => {
			expect(acoesDaAssinatura(semMarcos)).toContain('REGISTRAR_ENVIO')
		})

		/** Task 88: o PDF que o corretor subiu, para o correspondente mandar ao banco, em qualquer etapa. */
		it('com o PDF assinado do corretor, o correspondente baixa o arquivo; sem ele, não', () => {
			const assinado = { ...aceito, formularioEm: ontem, assinadoEm: ontem }
			expect(comOAssinado(['REGISTRAR_ENVIO'], { ...assinado, assinadoComArquivo: true })).toEqual([
				'REGISTRAR_ENVIO',
				'BAIXAR_ASSINADO',
			])
			expect(comOAssinado(['AVANCAR_ETAPA'], { ...assinado, assinadoComArquivo: true })).toContain(
				'BAIXAR_ASSINADO',
			)
			expect(comOAssinado(['REGISTRAR_ENVIO'], assinado)).not.toContain('BAIXAR_ASSINADO')
		})
	})

	describe('B08 · o que o corretor pode fazer', () => {
		/** Task 87: depois do aceite o corretor não cadastra simulação; a volta é do correspondente. */
		it('baixa o formulário só depois de liberado, e não cadastra simulação depois do aceite', () => {
			expect(acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', aceito)).toEqual([])
			expect(
				acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', {
					...aceito,
					formularioEm: ontem,
				}),
			).toContain('BAIXAR_FORMULARIO')
		})

		/** Task 88 (08/10): o corretor registra o assinado subindo o PDF; quem registra primeiro fecha. */
		it('registra o assinado com o formulário liberado, até alguém registrar', () => {
			const liberado = { ...aceito, formularioEm: ontem }
			expect(acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', aceito)).not.toContain(
				'REGISTRAR_ASSINADO',
			)
			expect(acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', liberado)).toContain(
				'REGISTRAR_ASSINADO',
			)
			expect(
				acoesDoCorretor('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA', {
					...liberado,
					assinadoEm: ontem,
				}),
			).not.toContain('REGISTRAR_ASSINADO')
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
