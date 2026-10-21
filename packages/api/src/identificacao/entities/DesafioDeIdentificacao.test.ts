import { describe, expect, it } from 'bun:test'
import { tryCatch } from '@shared/utils/TryCatch'
import { hashDe, TERMOS_VIGENTES } from '../objects'
import { DesafioDeIdentificacao } from './DesafioDeIdentificacao'

const T0 = new Date('2026-10-15T12:00:00Z')
const depois = (ms: number) => new Date(T0.getTime() + ms)
const CPF = '52998224725'

function comCodigo(codigo = '123456') {
	const d = DesafioDeIdentificacao.abrir({
		cpf: CPF,
		clienteId: null,
		destino: 'maria@gmail.com',
		agora: T0,
		termosVersao: TERMOS_VIGENTES,
	})
	d.enviarCodigo(codigo, T0)
	return d
}

const codigoDoErro = (fn: () => unknown) => (tryCatch(fn).error as { code?: string } | null)?.code

describe('DesafioDeIdentificacao', () => {
	it('guarda só o hash do CPF e do código', () => {
		const d = comCodigo()
		expect(d.cpfHash).toBe(hashDe(CPF))
		expect(JSON.stringify(d.props())).not.toContain('123456')
		expect(JSON.stringify(d.props())).not.toContain(CPF)
	})

	it('o código certo verifica, uma vez só', () => {
		const d = comCodigo()
		d.verificar('123456', depois(1000))
		expect(codigoDoErro(() => d.verificar('123456', depois(2000)))).toBe('DESAFIO_EXPIRADO')
	})

	it('o código errado conta tentativa e devolve as que sobram', () => {
		const d = comCodigo()
		expect(codigoDoErro(() => d.verificar('000000', depois(1000)))).toBe('CODIGO_INVALIDO')
		expect(d.tentativasRestantes).toBe(4)
	})

	it('esgota em 5 tentativas: depois disso nem o código certo vale', () => {
		const d = comCodigo()
		for (let i = 0; i < 5; i++) codigoDoErro(() => d.verificar('000000', depois(1000)))
		expect(codigoDoErro(() => d.verificar('123456', depois(1000)))).toBe('DESAFIO_EXPIRADO')
	})

	it('expira em 10 minutos', () => {
		const d = comCodigo()
		expect(codigoDoErro(() => d.verificar('123456', depois(10 * 60_000 + 1)))).toBe('DESAFIO_EXPIRADO')
	})

	it('vale no instante exato dos 10 minutos e deixa de valer 1 ms depois', () => {
		const d = comCodigo()
		d.verificar('123456', depois(10 * 60_000))
		expect(codigoDoErro(() => comCodigo().verificar('123456', depois(10 * 60_000 + 1)))).toBe(
			'DESAFIO_EXPIRADO',
		)
	})

	it('o reenvio não zera as tentativas: 3 erradas, reenvio e mais 2 esgotam', () => {
		const d = comCodigo('111111')
		for (let i = 0; i < 3; i++) codigoDoErro(() => d.verificar('000000', depois(1000)))
		d.enviarCodigo('222222', depois(2000))
		expect(d.tentativasRestantes).toBe(2)
		for (let i = 0; i < 2; i++)
			expect(codigoDoErro(() => d.verificar('000000', depois(3000)))).toBe('CODIGO_INVALIDO')
		expect(d.tentativasRestantes).toBe(0)
		expect(codigoDoErro(() => d.verificar('222222', depois(4000)))).toBe('DESAFIO_EXPIRADO')
	})

	it('o reenvio invalida o código anterior e renova a validade', () => {
		const d = comCodigo('111111')
		d.enviarCodigo('222222', depois(9 * 60_000))
		expect(codigoDoErro(() => d.verificar('111111', depois(9 * 60_000 + 1)))).toBe('CODIGO_INVALIDO')
		d.verificar('222222', depois(18 * 60_000))
	})

	it('reenviar um desafio esgotado ou expirado não o ressuscita', () => {
		const esgotado = comCodigo()
		for (let i = 0; i < 5; i++) codigoDoErro(() => esgotado.verificar('000000', depois(1000)))
		expect(codigoDoErro(() => esgotado.enviarCodigo('999999', depois(2000)))).toBe('DESAFIO_EXPIRADO')

		const vencido = comCodigo()
		expect(codigoDoErro(() => vencido.enviarCodigo('999999', depois(10 * 60_000 + 1)))).toBe(
			'DESAFIO_EXPIRADO',
		)
	})

	it('verificar sem código enviado é desafio inválido', () => {
		const d = DesafioDeIdentificacao.abrir({
			cpf: CPF,
			clienteId: null,
			destino: null,
			agora: T0,
			termosVersao: TERMOS_VIGENTES,
		})
		expect(codigoDoErro(() => d.verificar('123456', depois(1000)))).toBe('DESAFIO_INVALIDO')
	})

	it('só o desafio de CPF desconhecido aceita contato, e uma vez', () => {
		const conhecido = DesafioDeIdentificacao.abrir({
			cpf: CPF,
			clienteId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
			destino: 'cadastro@gmail.com',
			agora: T0,
			termosVersao: TERMOS_VIGENTES,
		})
		expect(codigoDoErro(() => conhecido.informarContato('outro@gmail.com', T0))).toBe('DESAFIO_INVALIDO')

		const novo = DesafioDeIdentificacao.abrir({
			cpf: CPF,
			clienteId: null,
			destino: null,
			agora: T0,
			termosVersao: TERMOS_VIGENTES,
		})
		novo.informarContato('maria@gmail.com', T0)
		expect(novo.destino).toBe('maria@gmail.com')
		expect(codigoDoErro(() => novo.informarContato('outra@gmail.com', T0))).toBe('DESAFIO_INVALIDO')
	})
})

describe('aceite dos termos (task 29, frente 3)', () => {
	it('o desafio nasce com a versão aceita e a hora do aceite', () => {
		const agora = new Date('2026-10-16T12:00:00Z')
		const d = DesafioDeIdentificacao.abrir({
			cpf: '52998224725',
			clienteId: null,
			destino: null,
			agora,
			termosVersao: TERMOS_VIGENTES,
		})
		expect(d.aceite).toEqual({ versao: TERMOS_VIGENTES, em: agora })
		expect(d.props()).toMatchObject({ termosVersao: TERMOS_VIGENTES, termosAceitosEm: agora })
	})

	it('o desafio de antes da frente 3, restaurado sem aceite, não inventa um', () => {
		const d = DesafioDeIdentificacao.restore({
			...DesafioDeIdentificacao.abrir({
				cpf: '52998224725',
				clienteId: null,
				destino: null,
				agora: new Date(),
				termosVersao: TERMOS_VIGENTES,
			}).props(),
			termosVersao: null,
			termosAceitosEm: null,
		})
		expect(d.aceite).toBeNull()
	})
})
