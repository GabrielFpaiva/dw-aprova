import { describe, expect, it } from 'bun:test'
import { acompanharReleituraDaEscrita, relerSemRepetir } from './releituraDaEscrita'

/**
 * Anexo B, item 18: a escrita já relê toda leitura montada (`chamarApi`), e a tela que ainda chamava
 * `recarregar` depois dela fazia um segundo GET do mesmo caminho. Com uma releitura da escrita em
 * curso, o `recarregar` espera por ela em vez de ir à API de novo.
 */
describe('hub · uma releitura só depois da escrita', () => {
	function adiada() {
		let resolver!: () => void
		const promessa = new Promise<void>(r => {
			resolver = r
		})
		return { promessa, resolver }
	}

	it('com a releitura da escrita em curso, o recarregar espera por ela e não relê de novo', async () => {
		const escrita = adiada()
		acompanharReleituraDaEscrita(escrita.promessa)
		let leituras = 0
		let terminou = false
		const recarregando = relerSemRepetir(async () => {
			leituras++
		}).then(() => {
			terminou = true
		})
		await Promise.resolve()
		expect(leituras).toBe(0)
		expect(terminou).toBe(false)
		escrita.resolver()
		await recarregando
		expect(leituras).toBe(0)
		expect(terminou).toBe(true)
	})

	it('o caminho que a escrita não relê (o perfil) relê mesmo com ela em curso', async () => {
		const escrita = adiada()
		acompanharReleituraDaEscrita(escrita.promessa)
		let leituras = 0
		await relerSemRepetir(
			async () => {
				leituras++
			},
			{ aEscritaRele: false },
		)
		expect(leituras).toBe(1)
		escrita.resolver()
	})

	it('sem escrita em curso, o recarregar relê', async () => {
		let leituras = 0
		await relerSemRepetir(async () => {
			leituras++
		})
		expect(leituras).toBe(1)
	})

	it('terminada a releitura da escrita, o próximo recarregar relê', async () => {
		const escrita = adiada()
		const acompanhada = acompanharReleituraDaEscrita(escrita.promessa)
		escrita.resolver()
		await acompanhada
		let leituras = 0
		await relerSemRepetir(async () => {
			leituras++
		})
		expect(leituras).toBe(1)
	})

	it('a releitura que falha não prende o recarregar nem o próximo', async () => {
		await acompanharReleituraDaEscrita(Promise.reject(new Error('502')))
		let leituras = 0
		await relerSemRepetir(async () => {
			leituras++
			throw new Error('502')
		})
		expect(leituras).toBe(1)
	})

	it('o fim de uma releitura antiga não esquece a da escrita seguinte', async () => {
		const primeira = adiada()
		const segunda = adiada()
		const acompanhada = acompanharReleituraDaEscrita(primeira.promessa)
		acompanharReleituraDaEscrita(segunda.promessa)
		primeira.resolver()
		await acompanhada
		let leituras = 0
		const recarregando = relerSemRepetir(async () => {
			leituras++
		})
		segunda.resolver()
		await recarregando
		expect(leituras).toBe(0)
	})
})
