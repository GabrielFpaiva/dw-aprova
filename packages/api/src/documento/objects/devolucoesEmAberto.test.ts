import { describe, expect, it } from 'bun:test'
import { SituacaoDocumento } from '@documento/enums'
import { type DocumentoNaLinhaDoTempo, devolucoesEmAberto } from './devolucoesEmAberto'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

let sequencia = 0
/** Um documento na linha do tempo do cliente; `criadoEm` crescente na ordem em que o teste chama. */
const doc = (
	situacao: SituacaoDocumento,
	comNegociacao: boolean,
	parcial: Partial<DocumentoNaLinhaDoTempo> = {},
): DocumentoNaLinhaDoTempo => {
	sequencia++
	return {
		id: `00000000-0000-4000-8000-${String(sequencia).padStart(12, '0')}`,
		clienteId: CLIENTE,
		tipo: 'CONTRACHEQUE',
		comNegociacao,
		situacao,
		criadoEm: sequencia,
		devolvidoEm: situacao === SituacaoDocumento.DEVOLVIDO ? sequencia : null,
		...parcial,
	}
}

describe('devolucoesEmAberto', () => {
	/**
	 * O onboarding pede mais de um contracheque (dois desde a task 29, frente 2; eram quatro, e o caso de
	 * quatro segue valendo). Devolvido o primeiro, os outros — mais novos, do mesmo tipo — não são reenvio
	 * dele: são do onboarding.
	 */
	it('quatro contracheques do onboarding, o primeiro devolvido: a devolução fica aberta', () => {
		const c1 = doc(SituacaoDocumento.DEVOLVIDO, false)
		const outros = [1, 2, 3].map(() => doc(SituacaoDocumento.AGUARDANDO_REVISAO, false))

		expect([...devolucoesEmAberto([c1, ...outros])]).toEqual([c1.id])
	})

	it('duas devoluções e um reenvio: fecha só a mais antiga', () => {
		const primeira = doc(SituacaoDocumento.DEVOLVIDO, false)
		const segunda = doc(SituacaoDocumento.DEVOLVIDO, false)
		const reenvio = doc(SituacaoDocumento.AGUARDANDO_REVISAO, true)

		expect([...devolucoesEmAberto([reenvio, segunda, primeira])]).toEqual([segunda.id])
	})

	/**
	 * Review do Codex no #69: o que conta é o momento da devolução, não a criação do devolvido. O
	 * anexo que chegou antes de o correspondente devolver não corrige nada.
	 */
	it('anexo criado depois do documento, mas antes da devolução, não fecha; depois dela, fecha', () => {
		const devolvido = doc(SituacaoDocumento.DEVOLVIDO, false, { criadoEm: 10, devolvidoEm: 30 })
		const antes = doc(SituacaoDocumento.AGUARDANDO_REVISAO, true, { criadoEm: 20 })
		const depois = doc(SituacaoDocumento.AGUARDANDO_REVISAO, true, { criadoEm: 40 })

		expect([...devolucoesEmAberto([devolvido, antes])]).toEqual([devolvido.id])
		expect([...devolucoesEmAberto([devolvido, antes, depois])]).toEqual([])
	})

	it('reenvio anterior à devolução não a fecha', () => {
		const anterior = doc(SituacaoDocumento.APROVADO, true)
		const devolvido = doc(SituacaoDocumento.DEVOLVIDO, false)

		expect([...devolucoesEmAberto([anterior, devolvido])]).toEqual([devolvido.id])
	})

	/** Upload começado e não confirmado, ou abandonado, não corrige nada. */
	it('reenvio em ENVIANDO ou ABANDONADO não fecha', () => {
		const devolvido = doc(SituacaoDocumento.DEVOLVIDO, false)
		const enviando = doc(SituacaoDocumento.ENVIANDO, true)
		const abandonado = doc(SituacaoDocumento.ABANDONADO, true)

		expect([...devolucoesEmAberto([devolvido, enviando, abandonado])]).toEqual([devolvido.id])
	})

	it('o reenvio devolvido de novo fecha a anterior e fica aberto no lugar dela', () => {
		const primeira = doc(SituacaoDocumento.DEVOLVIDO, true)
		const reenvioDevolvido = doc(SituacaoDocumento.DEVOLVIDO, true)

		expect([...devolucoesEmAberto([primeira, reenvioDevolvido])]).toEqual([reenvioDevolvido.id])
	})

	it('cliente e tipo são pares separados', () => {
		const devolvido = doc(SituacaoDocumento.DEVOLVIDO, false)
		const deOutroTipo = doc(SituacaoDocumento.AGUARDANDO_REVISAO, true, { tipo: 'RG_CPF' })
		const deOutroCliente = doc(SituacaoDocumento.AGUARDANDO_REVISAO, true, {
			clienteId: '7e2a4c81-3f5d-4b96-8c02-1a7e5f3d9b64',
		})

		expect([...devolucoesEmAberto([devolvido, deOutroTipo, deOutroCliente])]).toEqual([devolvido.id])
	})

	/** Mesmo instante: desempata pelo id, como a ordenação das filas. */
	it('no empate de criadoEm entre devoluções, o id decide qual é a mais antiga', () => {
		const primeira = doc(SituacaoDocumento.DEVOLVIDO, false, {
			id: '00000000-0000-4000-8000-00000000000a',
			criadoEm: 100,
			devolvidoEm: 100,
		})
		const segunda = doc(SituacaoDocumento.DEVOLVIDO, false, {
			id: '00000000-0000-4000-8000-00000000000b',
			criadoEm: 100,
			devolvidoEm: 100,
		})
		const reenvio = doc(SituacaoDocumento.AGUARDANDO_REVISAO, true, { criadoEm: 200 })

		expect([...devolucoesEmAberto([reenvio, segunda, primeira])]).toEqual([segunda.id])
	})

	/** No mesmo instante da devolução, o reenvio conta: `devolvidoEm <= criadoEm`. */
	it('reenvio no mesmo instante da devolução a fecha', () => {
		const devolvido = doc(SituacaoDocumento.DEVOLVIDO, false, { criadoEm: 100, devolvidoEm: 150 })
		const reenvio = doc(SituacaoDocumento.AGUARDANDO_REVISAO, true, { criadoEm: 150 })

		expect([...devolucoesEmAberto([devolvido, reenvio])]).toEqual([])
	})
})
