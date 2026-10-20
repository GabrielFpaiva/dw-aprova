import { describe, expect, it } from 'bun:test'
import type { DecisaoFinal } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import { SessaoDeIdentidade } from './SessaoDeIdentidade'

const agora = new Date('2026-10-19T12:00:00Z')
const nova = () =>
	SessaoDeIdentidade.abrir({
		clienteId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
		sessaoDidit: 'didit-1',
		consentimentoVersao: '2026-10',
		agora,
	})
const confirmada: DecisaoFinal = {
	status: 'APROVADA',
	resultado: 'CONFIRMADO',
	etapas: { documento: null, vida: { status: 'Approved', score: 91, riscos: [] }, rosto: null },
}

describe('SessaoDeIdentidade', () => {
	it('nasce aguardando, sem decisão nem exclusão pendente', () => {
		const s = nova()
		expect(s.situacao).toBe('AGUARDANDO')
		expect(s.decidida).toBe(false)
		expect(s.pendenteDeApagar).toBe(false)
	})

	it('a decisão grava o resultado e as etapas, e fica pendente de apagar na Didit', () => {
		const s = nova()
		s.decidir(confirmada, agora)
		expect(s.situacao).toBe('CONFIRMADO')
		expect(s.props().scores).toEqual(confirmada.etapas)
		expect(s.pendenteDeApagar).toBe(true)
		s.marcarApagada(agora)
		expect(s.pendenteDeApagar).toBe(false)
	})

	it('não decide duas vezes', () => {
		const s = nova()
		s.decidir(confirmada, agora)
		expect(() => s.decidir(confirmada, agora)).toThrow(BaseError)
	})

	it('consulta à Didit no máximo a cada 5 s', () => {
		const s = nova()
		expect(s.podeConsultar(agora)).toBe(true)
		s.marcarConsulta(agora)
		expect(s.podeConsultar(new Date(agora.getTime() + 4999))).toBe(false)
		expect(s.podeConsultar(new Date(agora.getTime() + 5000))).toBe(true)
	})

	it('reconhece o aviso repetido pelo id do evento', () => {
		const s = nova()
		expect(s.jaRecebeu('e-1')).toBe(false)
		s.registrarAviso('e-1')
		expect(s.jaRecebeu('e-1')).toBe(true)
		expect(s.jaRecebeu('e-2')).toBe(false)
	})

	it('o restore recusa resultado desconhecido', () => {
		expect(() => SessaoDeIdentidade.restore({ ...nova().props(), resultado: 'TALVEZ' as never })).toThrow(
			BaseError,
		)
	})
})
