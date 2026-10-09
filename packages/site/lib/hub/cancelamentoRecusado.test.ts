import { describe, expect, it, mock } from 'bun:test'
import { ErroDaApi } from './api'
import { encerrarCancelamentoRecusado, mensagemDoCancelamento } from './documentoPersonalizado'

const recusas = [
	{ status: 403, codigo: 'PEDIDO_DE_OUTRA_PESSOA', motivo: 'Só quem pediu' },
	{ status: 404, codigo: 'DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO', motivo: 'não existe mais' },
	{ status: 409, codigo: 'PEDIDO_COM_ANEXO', motivo: 'já tem arquivo' },
]

/** Review da #226: um GET que falha dentro do catch do DELETE não pode prender o diálogo. */
describe('hub · recusa do cancelamento e releitura', () => {
	for (const { status, codigo, motivo } of recusas) {
		it(`${status}: fecha o diálogo mesmo se a releitura falhar, sem dizer que a tela foi atualizada`, async () => {
			let aberto = true
			const fechar = mock(() => {
				aberto = false
			})
			const avisar = mock((_texto: string) => {})
			const recarregar = mock(async () => {
				throw new Error('rede indisponível')
			})

			await encerrarCancelamentoRecusado(new ErroDaApi(status, codigo), { recarregar, fechar, avisar })

			expect(recarregar).toHaveBeenCalledTimes(1)
			expect(aberto).toBe(false)
			expect(fechar).toHaveBeenCalledTimes(1)
			expect(avisar).toHaveBeenCalledTimes(1)
			const texto = avisar.mock.calls[0]?.[0]
			expect(texto).toContain(motivo)
			expect(texto).toContain('Não foi possível atualizar a tela. Atualize a página.')
			expect(texto).not.toContain('A tela foi atualizada.')
		})

		it(`${status}: espera a releitura terminar antes de fechar e avisar`, async () => {
			const erro = new ErroDaApi(status, codigo)
			const fechar = mock(() => {})
			const avisar = mock((_texto: string) => {})
			let terminar!: () => void
			const releitura = new Promise<void>(resolve => {
				terminar = resolve
			})
			const recarregar = mock(() => releitura)

			const encerrando = encerrarCancelamentoRecusado(erro, { recarregar, fechar, avisar })
			expect(recarregar).toHaveBeenCalledTimes(1)
			expect(fechar).not.toHaveBeenCalled()
			expect(avisar).not.toHaveBeenCalled()
			terminar()
			await encerrando

			expect(fechar).toHaveBeenCalledTimes(1)
			expect(avisar).toHaveBeenCalledWith(mensagemDoCancelamento(erro))
		})
	}
})
