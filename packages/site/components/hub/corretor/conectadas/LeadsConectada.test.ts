import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from '@/lib/hub/api'
import { confirmarLiberacao, rotuloDoContato } from './LeadsConectada'

/** Os passos da B03, gravando a ordem em que a tela os chama. */
function tela(liberar: () => Promise<unknown>) {
	const passos: string[] = []
	return {
		passos,
		liberar,
		reler: async () => {
			passos.push('reler')
		},
		fechar: () => passos.push('fechar'),
		errarNoDialogo: (texto: string) => passos.push(`no diálogo: ${texto}`),
		errarNaTela: (texto: string) => passos.push(`na tela: ${texto}`),
	}
}

describe('hub · B03 confirmar a liberação', () => {
	it('liberou: relê a fila e só então fecha o diálogo', async () => {
		const t = tela(async () => undefined)
		await confirmarLiberacao(t)
		expect(t.passos).toEqual(['reler', 'fechar'])
	})

	/**
	 * Re-review da #183 (revisar-pr, "a tela relê na recusa"): o `NADA_A_LIBERAR` dizia "Atualize a página"
	 * com o diálogo aberto e o Liberar habilitado. Recusa que diz que a linha está velha relê a B02 (o
	 * botão some), fecha o diálogo e deixa o erro sobre a lista relida.
	 */
	it('nada a liberar: relê, fecha o diálogo e mostra o erro na tela', async () => {
		const t = tela(async () => {
			throw new ErroDaApi(409, 'NADA_A_LIBERAR')
		})
		await confirmarLiberacao(t)
		expect(t.passos).toEqual(['reler', 'fechar', 'na tela: Este cliente não tem bloqueio a liberar.'])
	})

	it('toda recusa de linha velha faz o mesmo', async () => {
		for (const [status, codigo] of [
			[409, 'JORNADA_NAO_BLOQUEADA'],
			[409, 'TRANSICAO_INVALIDA'],
			[404, 'LEAD_NAO_ENCONTRADO'],
		] as const) {
			const t = tela(async () => {
				throw new ErroDaApi(status, codigo)
			})
			await confirmarLiberacao(t)
			expect(t.passos.slice(0, 2)).toEqual(['reler', 'fechar'])
			expect(t.passos[2]).toStartWith('na tela: ')
		}
	})

	it('a falha depois do commit também relê e fecha, com o texto da tela', async () => {
		for (const codigo of ['AUDITORIA_NAO_REGISTRADA', 'SAIDA_INVALIDA']) {
			const t = tela(async () => {
				throw new ErroDaApi(500, codigo)
			})
			await confirmarLiberacao(t)
			expect(t.passos.slice(0, 2)).toEqual(['reler', 'fechar'])
			expect(t.passos[2]).toStartWith('na tela: ')
		}
	})

	it('o que se corrige no diálogo fica nele, sem reler', async () => {
		for (const falha of [new ErroDaApi(422, 'MOTIVO_OBRIGATORIO'), new TypeError('Failed to fetch')]) {
			const t = tela(async () => {
				throw falha
			})
			await confirmarLiberacao(t)
			expect(t.passos).toHaveLength(1)
			expect(t.passos[0]).toStartWith('no diálogo: ')
		}
	})
})

describe('hub · B02 rótulo do botão de contato', () => {
	/** A API avança um estado por vez: o botão diz para onde o lead vai, em vez de um "Registrar" solto. */
	it('diz o próximo passo; reabrir só no encerrado; sem próximo, sem botão', () => {
		expect(rotuloDoContato('NOVO', 'CONTATO_PENDENTE')).toBe('Marcar contato pendente')
		expect(rotuloDoContato('CONTATO_PENDENTE', 'CONTATO_REALIZADO')).toBe('Marcar contato realizado')
		expect(rotuloDoContato('CONTATO_REALIZADO', 'EM_AVALIACAO')).toBe('Enviar para avaliação')
		expect(rotuloDoContato('SEM_POSSIBILIDADE', 'CONTATO_PENDENTE')).toBe('Reabrir')
		expect(rotuloDoContato('EM_AVALIACAO', null)).toBeNull()
	})
})
