import { describe, expect, it } from 'bun:test'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { telaNoApp } from './telaNoApp'

const em = (estado: EstadoJornada) =>
	Jornada.restore({
		id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
		clienteId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
		estado,
		documentosEnviados: 0,
	})

const COMPLETO = { nome: 'Maria da Silva', telefone: '83998765432' }

describe('a tela que o app recebe (task 29, frente 4)', () => {
	it('sem a identidade ligada, quem espera a identidade vê o explorar', () => {
		for (const estado of [
			EstadoJornada.PODE_CONTINUAR,
			EstadoJornada.DOCUMENTO_ENVIADO,
			EstadoJornada.FACE_FALHOU,
		])
			expect(telaNoApp(em(estado), false, COMPLETO)).toBe(TelaId.EXPLORAR)
	})

	it('com a identidade ligada, ou fora da identidade, é a tela da jornada', () => {
		for (const estado of Object.values(EstadoJornada)) {
			expect(telaNoApp(em(estado), true, COMPLETO)).toBe(em(estado).telaAtual())
			if (!em(estado).aguardaIdentidade)
				expect(telaNoApp(em(estado), false, COMPLETO)).toBe(em(estado).telaAtual())
		}
	})
})

describe('sem nome ou sem telefone, a tela do contato (task 119, D-2, C-D1)', () => {
	const CONTATOS: {
		caso: string
		contato: { nome: string | null; telefone: string | null }
		completo: boolean
	}[] = [
		{ caso: 'os dois', contato: COMPLETO, completo: true },
		{ caso: 'sem nome', contato: { nome: null, telefone: COMPLETO.telefone }, completo: false },
		{ caso: 'sem telefone', contato: { nome: COMPLETO.nome, telefone: null }, completo: false },
		{ caso: 'nenhum', contato: { nome: null, telefone: null }, completo: false },
		{ caso: 'nome vazio', contato: { nome: '', telefone: COMPLETO.telefone }, completo: false },
		{ caso: 'telefone vazio', contato: { nome: COMPLETO.nome, telefone: '' }, completo: false },
		{ caso: 'nome só espaços', contato: { nome: '   ', telefone: COMPLETO.telefone }, completo: false },
		{ caso: 'telefone só espaços', contato: { nome: COMPLETO.nome, telefone: '   ' }, completo: false },
	]

	it('a tabela cobre os 15 estados da jornada', () => {
		expect(Object.values(EstadoJornada)).toHaveLength(15)
	})

	for (const { caso, contato, completo } of CONTATOS)
		for (const ligada of [true, false])
			it(`${caso}, identidade ${ligada ? 'ligada' : 'desligada'}: ${completo ? 'a regra de hoje' : 'DADOS_DE_CONTATO'} em todo estado`, () => {
				for (const estado of Object.values(EstadoJornada)) {
					const jornada = em(estado)
					const deHoje = !ligada && jornada.aguardaIdentidade ? TelaId.EXPLORAR : jornada.telaAtual()
					expect(telaNoApp(jornada, ligada, contato)).toBe(completo ? deHoje : TelaId.DADOS_DE_CONTATO)
				}
			})
})
