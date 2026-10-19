import { describe, expect, it } from 'bun:test'
import { PREFERENCIAS_DE_ANDAR } from '../../../api/src/estoque/enums/PreferenciaAndar'
import { ErroDaApi, ErroDeRede, mensagemDoErro } from '../api/erros'
import { criarTravaUnica } from './acaoUnica'
import { enviarInteresse, INTERESSE_ENVIADO, OPCOES_DE_ANDAR } from './interesse'

const falha = (erro: unknown) => async () => {
	throw erro
}

describe('enviar o interesse', () => {
	it('201: enviado', async () => {
		expect(await enviarInteresse(async () => ({ id: 'i1' }))).toEqual({
			tipo: 'enviado',
			mensagem: INTERESSE_ENVIADO,
		})
	})

	it('INTERESSE_JA_REGISTRADO conta como enviado, com a mensagem do mapa', async () => {
		const erro = new ErroDaApi(409, 'INTERESSE_JA_REGISTRADO')
		expect(await enviarInteresse(falha(erro))).toEqual({ tipo: 'enviado', mensagem: mensagemDoErro(erro) })
	})

	it('o imóvel que saiu do ar não fica no diálogo: vai para a tela de erro, com "Ver outros imóveis"', async () => {
		for (const codigo of ['EMPREENDIMENTO_INDISPONIVEL', 'EMPREENDIMENTO_NAO_ENCONTRADO']) {
			const erro = new ErroDaApi(409, codigo)
			expect(await enviarInteresse(falha(erro))).toEqual({ tipo: 'sair', erro })
		}
	})

	it('o resto fica no diálogo, com a mensagem, para tentar de novo', async () => {
		expect(await enviarInteresse(falha(new ErroDeRede()))).toEqual({
			tipo: 'erro',
			mensagem: mensagemDoErro(new ErroDeRede()),
		})
		const erro = new ErroDaApi(500, 'ERRO_NOVO_DA_API')
		expect(await enviarInteresse(falha(erro))).toEqual({ tipo: 'erro', mensagem: mensagemDoErro(erro) })
	})

	it('dois toques no mesmo tick mandam um pedido só (I6)', async () => {
		let pedidos = 0
		const trava = criarTravaUnica()
		const registrar = async () => {
			pedidos++
			await new Promise(r => setTimeout(r, 5))
			return { id: 'i1' }
		}
		await Promise.all([
			trava.executar(() => enviarInteresse(registrar)),
			trava.executar(() => enviarInteresse(registrar)),
		])
		expect(pedidos).toBe(1)
	})
})

describe('as opções de andar', () => {
	it('uma para cada preferência que a API aceita, na ordem dela', () => {
		expect(OPCOES_DE_ANDAR.map(o => o.valor)).toEqual([...PREFERENCIAS_DE_ANDAR])
	})
	it('com os rótulos do pen', () => {
		expect(OPCOES_DE_ANDAR.map(o => o.rotulo)).toEqual(['Térreo', 'Andar intermediário', 'Último andar'])
	})
})
