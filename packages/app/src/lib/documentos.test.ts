import { describe, expect, it } from 'bun:test'
import type { ItemDosMeusDocumentos } from '../api/tipos'
import { acaoDoItem, rotuloDoTipo, TEXTO_DA_SITUACAO, textoDaSituacao, tomDaSituacao } from './documentos'

const item = (o: Partial<ItemDosMeusDocumentos>): ItemDosMeusDocumentos => ({
	tipo: 'EXTRATO_BANCARIO',
	situacao: 'FALTA',
	documentoId: null,
	enviaPeloApp: true,
	...o,
})

describe('documentos no app', () => {
	it('o nome de cada tipo que a lista pode trazer, antes e depois da #297 (task 105)', () => {
		expect(rotuloDoTipo('EXTRATO_BANCARIO')).toBe('Extrato bancário')
		expect(rotuloDoTipo('COMPROVANTE_RESIDENCIA')).toBe('Comprovante de residência')
		expect(rotuloDoTipo('RG_CPF')).toBe('Documento de identidade')
		expect(rotuloDoTipo('CONTRACHEQUE')).toBe('Contracheque')
		expect(rotuloDoTipo('CERTIDAO_NASCIMENTO')).toBe('Certidão de nascimento')
		expect(rotuloDoTipo('CERTIDAO_ESTADO_CIVIL')).toBe('Certidão de estado civil')
		expect(rotuloDoTipo('FGTS')).toBe('Extrato do FGTS')
	})

	it('tipo que o app não conhece (API à frente): "Documento", nunca em branco', () => {
		expect(rotuloDoTipo('ALGO_NOVO')).toBe('Documento')
	})

	it('a devolução não leva o motivo do revisor', () => {
		expect(TEXTO_DA_SITUACAO.DEVOLVIDO).toBe('Precisa enviar de novo')
	})

	it('o que falta ou voltou e vai pelo app: enviar, ou enviar de novo', () => {
		expect(acaoDoItem(item({ situacao: 'FALTA' }))).toBe('ENVIAR')
		expect(acaoDoItem(item({ situacao: 'DEVOLVIDO', documentoId: 'd1' }))).toBe('ENVIAR_DE_NOVO')
	})

	/** Ruling I8: a identidade volta pelo corretor; quem decide é a API (`enviaPeloApp`), não o tipo. */
	it('o que vai pelo corretor: falar com ele, nunca o botão de enviar', () => {
		expect(acaoDoItem(item({ tipo: 'RG_CPF', situacao: 'DEVOLVIDO', enviaPeloApp: false }))).toBe('CORRETOR')
		expect(acaoDoItem(item({ tipo: 'OUTRO', situacao: 'FALTA', enviaPeloApp: false }))).toBe('CORRETOR')
	})

	it('em revisão ou aprovado: nada a fazer', () => {
		expect(acaoDoItem(item({ situacao: 'EM_REVISAO', documentoId: 'd1' }))).toBeNull()
		expect(acaoDoItem(item({ situacao: 'APROVADO', documentoId: 'd1', enviaPeloApp: false }))).toBeNull()
	})

	/** C-C3: na consulta (sem negociação) nada se envia por aqui, nem se fala com o corretor; só o devolvido reenvia. */
	it('na consulta: o devolvido reenvia pela pré-aprovação, e o resto não tem ação', () => {
		expect(acaoDoItem(item({ situacao: 'DEVOLVIDO', documentoId: 'd1', enviaPeloApp: false }), true)).toBe(
			'REENVIAR',
		)
		expect(acaoDoItem(item({ situacao: 'DEVOLVIDO', documentoId: 'd1', enviaPeloApp: true }), true)).toBe(
			'REENVIAR',
		)
		expect(acaoDoItem(item({ situacao: 'FALTA', enviaPeloApp: false }), true)).toBeNull()
		expect(
			acaoDoItem(item({ situacao: 'EM_REVISAO', documentoId: 'd1', enviaPeloApp: false }), true),
		).toBeNull()
		expect(
			acaoDoItem(item({ situacao: 'APROVADO', documentoId: 'd1', enviaPeloApp: false }), true),
		).toBeNull()
		expect(acaoDoItem(item({ situacao: 'DEVOLVIDO', documentoId: 'd1', enviaPeloApp: false }), false)).toBe(
			'CORRETOR',
		)
	})

	/** revisar-pr §4: com a API à frente, a situação nova não derruba a 20.1 (o lookup sem fallback dava `undefined`). */
	it('situação que o app não conhece: um texto neutro, o tom de "em revisão" e nenhuma ação', () => {
		const nova = item({ situacao: 'OUTRA' as ItemDosMeusDocumentos['situacao'], documentoId: 'd1' })
		expect(textoDaSituacao(nova.situacao)).toBe('Em andamento')
		expect(tomDaSituacao(nova.situacao)).toBe('revisao')
		expect(acaoDoItem(nova)).toBeNull()
		expect(textoDaSituacao('DEVOLVIDO')).toBe('Precisa enviar de novo')
		expect(tomDaSituacao('APROVADO')).toBe('aprovado')
	})
})
