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

describe('a tela que o app recebe (task 29, frente 4)', () => {
	it('sem a Didit, quem espera a identidade vê o explorar', () => {
		for (const estado of [
			EstadoJornada.PODE_CONTINUAR,
			EstadoJornada.DOCUMENTO_ENVIADO,
			EstadoJornada.FACE_FALHOU,
		])
			expect(telaNoApp(em(estado), false)).toBe(TelaId.EXPLORAR)
	})

	it('com a Didit, ou fora da identidade, é a tela da jornada', () => {
		for (const estado of Object.values(EstadoJornada)) {
			expect(telaNoApp(em(estado), true)).toBe(em(estado).telaAtual())
			if (!em(estado).aguardaIdentidade) expect(telaNoApp(em(estado), false)).toBe(em(estado).telaAtual())
		}
	})
})
