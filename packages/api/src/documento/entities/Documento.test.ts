import { describe, expect, it } from 'bun:test'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { BaseError } from '@shared/types/BaseError'
import { Documento } from './Documento'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const REVISOR = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'

const novo = () =>
	Documento.criar({
		clienteId: CLIENTE,
		negociacaoId: NEGOCIACAO,
		tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
		origem: OrigemDocumento.WHATSAPP,
		nomeArquivo: 'comprovante de residência (março).pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1_400_000,
		anexadoPor: CORRETOR,
		tentativa: 1,
	})

const pronto = () => {
	const documento = novo()
	documento.confirmarEnvio()
	return documento
}

describe('Documento', () => {
	it('nasce ENVIANDO, porque o arquivo ainda não subiu', () => {
		expect(novo().situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	/**
	 * A chave é o id, e não o nome do arquivo: o Supabase Storage recusa chave fora do ASCII,
	 * e o cliente manda `certidão.pdf` no primeiro dia. O nome com acento vive no agregado.
	 */
	it('a chave no storage é o id, não o nome do arquivo', () => {
		const documento = novo()

		expect(documento.chave).toBe(`documento/${documento.id.value}`)
		expect(documento.nomeArquivo).toBe('comprovante de residência (março).pdf')
	})

	it('confirmar o envio abre para revisão', () => {
		expect(pronto().situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('aprovar registra quem revisou e quando', () => {
		const documento = pronto()
		documento.aprovar(REVISOR)

		expect(documento.situacao).toBe(SituacaoDocumento.APROVADO)
		expect(documento.revisadoPor?.value).toBe(REVISOR)
		expect(documento.revisadoEm).toBeInstanceOf(Date)
	})

	it('devolver exige motivo — sem ele a B09 mostra "Devolvido" e ninguém sabe o que pedir', () => {
		const documento = pronto()
		const erro = (() => {
			try {
				documento.devolver(REVISOR, '   ')
				return null
			} catch (e) {
				return e as BaseError<string>
			}
		})()

		expect(erro?.code).toBe('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO')
		expect(documento.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('documento devolvido não volta para revisão — o reenvio é documento novo', () => {
		const documento = pronto()
		documento.devolver(REVISOR, 'ilegível na parte do endereço')

		expect(documento.situacao).toBe(SituacaoDocumento.DEVOLVIDO)
		expect(() => documento.aprovar(REVISOR)).toThrow()
		expect(() => documento.confirmarEnvio()).toThrow()
	})

	it('aprovado e devolvido não estão vivos; o índice único não os vê', () => {
		const aprovado = pronto()
		aprovado.aprovar(REVISOR)
		const devolvido = pronto()
		devolvido.devolver(REVISOR, 'ilegível')

		expect(pronto().estaVivo).toBe(true)
		expect(novo().estaVivo).toBe(true)
		expect(aprovado.estaVivo).toBe(true)
		expect(devolvido.estaVivo).toBe(false)
	})

	it('restore recusa devolvido sem motivo, que é linha corrompida', () => {
		expect(() =>
			Documento.restore({
				id: '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20',
				clienteId: CLIENTE,
				negociacaoId: NEGOCIACAO,
				tipo: TipoDocumento.RG_CPF,
				origem: OrigemDocumento.APP,
				situacao: SituacaoDocumento.DEVOLVIDO,
				nomeArquivo: 'rg.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 100,
				tentativa: 1,
				anexadoPor: null,
				revisadoPor: REVISOR,
				revisadoEm: new Date(),
				motivoDevolucao: null,
				enviadoEm: new Date(),
			}),
		).toThrow()
	})

	it('restore recusa enviando com revisor, que é linha corrompida', () => {
		expect(() =>
			Documento.restore({
				id: '4a8b1e30-7c2d-4f95-9e10-6b3c8a2d4f01',
				clienteId: CLIENTE,
				negociacaoId: NEGOCIACAO,
				tipo: TipoDocumento.RG_CPF,
				origem: OrigemDocumento.APP,
				situacao: SituacaoDocumento.ENVIANDO,
				nomeArquivo: 'rg.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 100,
				tentativa: 1,
				anexadoPor: null,
				revisadoPor: REVISOR,
				revisadoEm: null,
				motivoDevolucao: null,
				enviadoEm: new Date(),
			}),
		).toThrow()
	})

	it('guarda quando foi abandonado, no relógio da aplicação, e só no abandono (revisar-pr da #150)', () => {
		const documento = novo()
		expect(documento.abandonadoEm).toBeNull()
		const antes = Date.now()
		documento.abandonar()
		expect(documento.abandonadoEm?.getTime()).toBeGreaterThanOrEqual(antes)

		const restaurado = (situacao: SituacaoDocumento) =>
			Documento.restore({
				id: documento.id.value,
				clienteId: CLIENTE,
				negociacaoId: NEGOCIACAO,
				tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
				origem: OrigemDocumento.WHATSAPP,
				situacao,
				nomeArquivo: 'x.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1,
				tentativa: 1,
				anexadoPor: CORRETOR,
				revisadoPor: null,
				revisadoEm: null,
				motivoDevolucao: null,
				enviadoEm: new Date('2026-08-01T12:00:00Z'),
				abandonadoEm: new Date('2026-08-02T12:00:00Z'),
			}).abandonadoEm
		expect(restaurado(SituacaoDocumento.ABANDONADO)).toEqual(new Date('2026-08-02T12:00:00Z'))
		expect(restaurado(SituacaoDocumento.ENVIANDO)).toBeNull()
	})
})

/**
 * Task 89 (reunião de 08/10): o documento fora da lista padrão. O arquivo é um `PERSONALIZADO` que
 * aponta para a vaga e leva o nome e a descrição dela; os tipos da lista não têm vaga.
 */
/**
 * A conferência do corretor na pré-aprovação do app (task 29, frente 4; o Gabriel, sobre a #297, em 20/10): conta para
 * liberar a pré-aprovação, e o documento segue esperando o correspondente aprovar.
 */
describe('Documento conferido pelo corretor', () => {
	it('conferir não aprova: o documento segue aguardando a revisão do correspondente', () => {
		const d = pronto()
		d.conferirPeloCorretor(new Date(Date.UTC(2026, 9, 20, 12)))
		expect(d.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
		expect(d.conferidoPeloCorretorEm).toEqual(new Date(Date.UTC(2026, 9, 20, 12)))
		expect(d.revisadoPor).toBeNull()
		d.aprovar(REVISOR)
		expect(d.situacao).toBe(SituacaoDocumento.APROVADO)
	})

	it('a segunda conferência não muda a hora da primeira', () => {
		const d = pronto()
		d.conferirPeloCorretor(new Date(Date.UTC(2026, 9, 20, 12)))
		d.conferirPeloCorretor(new Date(Date.UTC(2026, 9, 21, 12)))
		expect(d.conferidoPeloCorretorEm).toEqual(new Date(Date.UTC(2026, 9, 20, 12)))
	})

	it('só o que aguarda revisão se confere', () => {
		const enviando = novo()
		expect(() => enviando.conferirPeloCorretor(new Date())).toThrow(BaseError)
		const devolvido = pronto()
		devolvido.devolver(REVISOR, 'Cortado')
		expect(() => devolvido.conferirPeloCorretor(new Date())).toThrow(BaseError)
	})
})

describe('Documento personalizado', () => {
	const VAGA = {
		id: '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
		nome: 'Declaração do empregador',
		descricao: 'Com o salário de setembro',
	}
	const base = {
		clienteId: CLIENTE,
		negociacaoId: NEGOCIACAO,
		origem: OrigemDocumento.WHATSAPP,
		nomeArquivo: 'declaracao.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 10_000,
		anexadoPor: CORRETOR,
		tentativa: 1,
	}

	it('o personalizado nasce com a vaga, o nome e a descrição dela', () => {
		const documento = Documento.criar({ ...base, tipo: TipoDocumento.PERSONALIZADO, personalizado: VAGA })

		expect(documento.personalizado?.id.value).toBe(VAGA.id)
		expect(documento.personalizado?.nome).toBe(VAGA.nome)
		expect(documento.personalizado?.descricao).toBe(VAGA.descricao)
	})

	it('personalizado sem vaga não nasce', () => {
		expect(() => Documento.criar({ ...base, tipo: TipoDocumento.PERSONALIZADO })).toThrow()
	})

	it('tipo da lista com vaga também não', () => {
		expect(() =>
			Documento.criar({ ...base, tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, personalizado: VAGA }),
		).toThrow()
	})

	it('o tipo da lista nasce sem vaga', () => {
		expect(novo().personalizado).toBeNull()
	})

	it('restaurar recusa o personalizado sem o nome da vaga', () => {
		const props = {
			id: '8d2f3e4a-5b6c-4d7e-8f90-a1b2c3d4e5f6',
			...base,
			tipo: TipoDocumento.PERSONALIZADO,
			situacao: SituacaoDocumento.AGUARDANDO_REVISAO,
			revisadoPor: null,
			revisadoEm: null,
			motivoDevolucao: null,
			enviadoEm: new Date(),
			personalizadoId: VAGA.id,
			nomePersonalizado: null,
			descricaoPersonalizada: null,
		}
		const { error } = (() => {
			try {
				Documento.restore(props)
				return { error: null }
			} catch (e) {
				return { error: e as BaseError }
			}
		})()
		expect(error?.code).toBe('DOCUMENTO_CORROMPIDO')
		expect(
			Documento.restore({ ...props, nomePersonalizado: VAGA.nome, descricaoPersonalizada: VAGA.descricao })
				.personalizado?.nome,
		).toBe(VAGA.nome)
	})
})
