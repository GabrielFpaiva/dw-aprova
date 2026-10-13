import { describe, expect, it } from 'bun:test'
import { LimiteDeIdentificacao } from './LimiteDeIdentificacao'

const HORA = 60 * 60 * 1000

function relogio(inicio = 1_000_000) {
	let agora = inicio
	return { agora: () => agora, andar: (ms: number) => (agora += ms) }
}

/** Task 52, camada 2: o atrito da identificação do app, por CPF e no total de clientes novos. */
describe('LimiteDeIdentificacao', () => {
	it('o mesmo CPF passa 5 vezes na hora; a sexta é excesso, e outro CPF segue', () => {
		const limite = LimiteDeIdentificacao.com({ limitePorCpf: 5, agora: relogio().agora })
		for (let i = 0; i < 5; i++) expect(limite.tentativa('52998224725')).toBe('segue')
		expect(limite.tentativa('52998224725')).toBe('excesso')
		expect(limite.tentativa('11144477735')).toBe('segue')
	})

	it('a janela vira depois de uma hora, e o CPF volta a passar', () => {
		const tempo = relogio()
		const limite = LimiteDeIdentificacao.com({ limitePorCpf: 1, agora: tempo.agora })
		expect(limite.tentativa('52998224725')).toBe('segue')
		expect(limite.tentativa('52998224725')).toBe('excesso')
		tempo.andar(HORA)
		expect(limite.tentativa('52998224725')).toBe('segue')
	})

	it('acima do teto de clientes novos é excesso, e o alarme sai uma vez por janela, sem CPF', () => {
		const tempo = relogio()
		const alarmes: string[] = []
		const limite = LimiteDeIdentificacao.com({
			limiteDeNovos: 2,
			agora: tempo.agora,
			alarme: mensagem => alarmes.push(mensagem),
		})
		expect(limite.clienteNovo()).toBe('segue')
		expect(limite.clienteNovo()).toBe('segue')
		expect(limite.clienteNovo()).toBe('excesso')
		expect(limite.clienteNovo()).toBe('excesso')
		expect(alarmes).toHaveLength(1)
		expect(alarmes[0]).toContain('[api] alarme')
		expect(alarmes[0]).not.toMatch(/\d{11}/)

		tempo.andar(HORA)
		expect(limite.clienteNovo()).toBe('segue')
		limite.clienteNovo()
		expect(limite.clienteNovo()).toBe('excesso')
		expect(alarmes).toHaveLength(2)
	})
})
