import { describe, expect, it } from 'bun:test'
import { acoesDaNegociacao } from './acoesDaNegociacao'
import { avisoDaAcaoDoFinanciamento } from './avisosDeSucesso'
import { type AssinaturaLida, complementoDaAssinatura, problemaDoFormulario } from './formulario'

const dia = (d: number) => new Date(Date.UTC(2026, 9, d, 15))
const aceito: AssinaturaLida = {
	aceiteEm: dia(1),
	formularioEm: null,
	formularioPor: null,
	entrevistaEm: null,
	assinadoEm: null,
	assinadoComArquivo: false,
	pedeEntrevista: false,
}

describe('hub · etapa de assinatura (task 03)', () => {
	describe('o complemento da linha "Aguardando assinatura"', () => {
		it('diz o que falta logo depois do aceite', () => {
			expect(complementoDaAssinatura(aceito)).toBe('formulário a liberar')
		})

		it('com renda informal, a entrevista entra na linha, feita ou a fazer', () => {
			expect(complementoDaAssinatura({ ...aceito, pedeEntrevista: true })).toBe(
				'formulário a liberar · entrevista a fazer',
			)
			expect(complementoDaAssinatura({ ...aceito, pedeEntrevista: true, entrevistaEm: dia(3) })).toBe(
				'formulário a liberar · entrevista em 03/10',
			)
		})

		it('com tudo registrado, as datas de cada marco', () => {
			expect(complementoDaAssinatura({ ...aceito, formularioEm: dia(2), assinadoEm: dia(5) })).toBe(
				'formulário liberado em 02/10 · assinado recebido em 05/10',
			)
		})

		/** Task 88: o assinado que o corretor registrou subindo o PDF. */
		it('o assinado com o PDF do corretor diz que o arquivo veio', () => {
			expect(
				complementoDaAssinatura({
					...aceito,
					formularioEm: dia(2),
					assinadoEm: dia(5),
					assinadoComArquivo: true,
				}),
			).toBe('formulário liberado em 02/10 · assinado recebido em 05/10, com o PDF')
		})

		it('sem aceite gravado (processo de antes da task) ou sem o campo (API de antes), nada', () => {
			expect(complementoDaAssinatura({ ...aceito, aceiteEm: null })).toBeUndefined()
			expect(complementoDaAssinatura(undefined)).toBeUndefined()
		})
	})

	describe('o arquivo do formulário antes de subir', () => {
		const arquivo = (nome: string, tipo: string, bytes: number) =>
			new File([new Uint8Array(bytes)], nome, { type: tipo })

		it('recusa o que não é PDF, com o código que a API daria', () => {
			expect(problemaDoFormulario(arquivo('f.docx', 'application/msword', 10), 10)).toBe(
				'FORMULARIO_INVALIDO',
			)
		})

		it('recusa o que passa do limite da G05', () => {
			expect(problemaDoFormulario(arquivo('f.pdf', 'application/pdf', 2 * 1024 * 1024), 1)).toBe(
				'ARQUIVO_ACIMA_DO_LIMITE',
			)
		})

		it('aceita o PDF dentro do limite, mesmo sem o tipo declarado pelo navegador', () => {
			expect(problemaDoFormulario(arquivo('f.PDF', '', 10), 1)).toBeNull()
		})
	})

	describe('B08 · os botões do corretor vêm da API', () => {
		const leitura = (acoes?: string[]) => ({
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO' as const,
			financiamento: { etapa: 'AGUARDANDO_ASSINATURA' },
			acoes,
		})

		it('baixar o formulário e registrar a entrevista só quando a API oferece', () => {
			expect(acoesDaNegociacao(leitura(['BAIXAR_FORMULARIO', 'REGISTRAR_ENTREVISTA']))).toMatchObject({
				baixarFormulario: true,
				registrarEntrevista: true,
			})
			expect(acoesDaNegociacao(leitura([]))).toMatchObject({
				baixarFormulario: false,
				registrarEntrevista: false,
			})
			// a API de antes da task não manda `acoes`
			expect(acoesDaNegociacao(leitura())).toMatchObject({
				baixarFormulario: false,
				registrarEntrevista: false,
			})
		})

		it('o assinado com o PDF (task 88) também só quando a API oferece', () => {
			expect(acoesDaNegociacao(leitura(['REGISTRAR_ASSINADO']))).toMatchObject({ registrarAssinado: true })
			expect(acoesDaNegociacao(leitura(['BAIXAR_FORMULARIO']))).toMatchObject({ registrarAssinado: false })
			expect(acoesDaNegociacao(leitura())).toMatchObject({ registrarAssinado: false })
		})

		it('a entrevista registrada ganha o aviso de sucesso', () => {
			expect(avisoDaAcaoDoFinanciamento('/processos-caixa/p1/entrevista')).toBe(
				'Entrevista da renda informal registrada.',
			)
		})
	})
})
