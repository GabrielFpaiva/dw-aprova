import { describe, expect, it, mock } from 'bun:test'
import { type KeyedMutator, mutate } from 'swr'
import { ErroDaApi, relerComResultado } from './api'
import {
	cancelarPedidoEAtualizar,
	encerrarCancelamentoRecusado,
	mensagemDoCancelamento,
	semPedidoCancelado,
} from './documentoPersonalizado'
import { acompanharReleituraDaEscrita } from './releituraDaEscrita'

type Dados = { podeCancelar: boolean; personalizados?: { id: string }[]; pedidos?: { id: string }[] }

/** O mesmo mutate do SWR usado pelo hook, com o cache isolado por caminho. */
async function leituraDoPedido(dados: Dados = { podeCancelar: true }) {
	const caminho = `/clientes/${crypto.randomUUID()}/documentos`
	const atualizar = mutate.bind(null, caminho) as KeyedMutator<Dados>
	await atualizar(dados, { revalidate: false })
	return { caminho, atualizar, lerCache: () => mutate<Dados>(caminho) }
}

const recusas = [
	{ status: 403, codigo: 'PEDIDO_DE_OUTRA_PESSOA', motivo: 'Só quem pediu' },
	{ status: 404, codigo: 'DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO', motivo: 'não existe mais' },
	{ status: 409, codigo: 'PEDIDO_COM_ANEXO', motivo: 'já tem arquivo' },
]

/** Review da #226: um GET que falha dentro do catch do DELETE não pode prender o diálogo. */
describe('hub · recusa do cancelamento e releitura', () => {
	for (const { status, codigo, motivo } of recusas) {
		it(`${status}: fecha o diálogo mesmo se a releitura falhar, sem dizer que a tela foi atualizada`, async () => {
			const leitura = await leituraDoPedido()
			let aberto = true
			const fechar = mock(() => {
				aberto = false
			})
			const avisar = mock((_texto: string) => {})
			const ler = mock(async (_caminho: string): Promise<Dados> => {
				throw new Error('rede indisponível')
			})
			const recarregar = () => relerComResultado(leitura.caminho, leitura.atualizar, ler)

			await encerrarCancelamentoRecusado(new ErroDaApi(status, codigo), { recarregar, fechar, avisar })

			expect(ler).toHaveBeenCalledWith(leitura.caminho)
			expect(ler).toHaveBeenCalledTimes(1)
			expect(await leitura.lerCache()).toEqual({ podeCancelar: true })
			expect(aberto).toBe(false)
			expect(fechar).toHaveBeenCalledTimes(1)
			expect(avisar).toHaveBeenCalledTimes(1)
			const texto = avisar.mock.calls[0]?.[0]
			expect(texto).toContain(motivo)
			expect(texto).toContain('Não foi possível atualizar a tela. Atualize a página.')
			expect(texto).not.toContain('A tela foi atualizada.')
		})

		it(`${status}: espera a releitura terminar antes de fechar e avisar`, async () => {
			const leitura = await leituraDoPedido()
			const erro = new ErroDaApi(status, codigo)
			const fechar = mock(() => {})
			const avisar = mock((_texto: string) => {})
			let terminar!: (dados: Dados) => void
			const releitura = new Promise<Dados>(resolve => {
				terminar = resolve
			})
			const ler = mock((_caminho: string) => releitura)
			const recarregar = () => relerComResultado(leitura.caminho, leitura.atualizar, ler)

			const encerrando = encerrarCancelamentoRecusado(erro, { recarregar, fechar, avisar })
			expect(ler).toHaveBeenCalledWith(leitura.caminho)
			expect(ler).toHaveBeenCalledTimes(1)
			expect(fechar).not.toHaveBeenCalled()
			expect(avisar).not.toHaveBeenCalled()
			terminar({ podeCancelar: false })
			await encerrando

			expect(fechar).toHaveBeenCalledTimes(1)
			expect(await leitura.lerCache()).toEqual({ podeCancelar: false })
			expect(avisar).toHaveBeenCalledWith(mensagemDoCancelamento(erro))
		})
	}

	it('a releitura global em curso não esconde a falha deste GET', async () => {
		const leitura = await leituraDoPedido()
		let terminar!: () => void
		const global = acompanharReleituraDaEscrita(
			new Promise<void>(resolve => {
				terminar = resolve
			}),
		)
		const ler = mock(async (_caminho: string): Promise<Dados> => {
			throw new Error('rede')
		})
		try {
			expect(await relerComResultado(leitura.caminho, leitura.atualizar, ler)).toBe(false)
			expect(ler).toHaveBeenCalledWith(leitura.caminho)
			expect(await leitura.lerCache()).toEqual({ podeCancelar: true })
		} finally {
			terminar()
			await global
		}
	})

	it('sem caminho, não confirma uma atualização nem chama o leitor', async () => {
		const leitura = await leituraDoPedido()
		const ler = mock(async (_caminho: string): Promise<Dados> => ({ podeCancelar: false }))
		expect(await relerComResultado(null, leitura.atualizar, ler)).toBe(false)
		expect(ler).not.toHaveBeenCalled()
	})
})

/** Review da #226: DELETE bem-sucedido com GET que falha também precisa de um aviso verdadeiro. */
describe('hub · cancelamento confirmado e releitura', () => {
	for (const campo of ['personalizados', 'pedidos'] as const) {
		for (const falha of [false, true]) {
			it(`${campo}: remove só o pedido cancelado do cache com GET ${falha ? 'falhando' : 'bem-sucedido'}`, async () => {
				const leitura = await leituraDoPedido({ podeCancelar: true, [campo]: [{ id: 'v1' }, { id: 'v2' }] })
				const pedido = { id: 'v1', nome: 'Declaração do empregador' }
				const cancelar = mock(async (_id: string) => {})
				const fechar = mock(() => {})
				const avisar = mock((_texto: string) => {})
				const ler = mock(async (_caminho: string): Promise<Dados> => {
					// O pedido sai do cache antes de esperar pela rede.
					expect((await leitura.lerCache())?.[campo]).toEqual([{ id: 'v2' }])
					if (falha) throw new Error('rede indisponível')
					return { podeCancelar: false, [campo]: [{ id: 'v2' }] }
				})
				await cancelarPedidoEAtualizar(
					pedido,
					{
						removerDaLista: async id => {
							await leitura.atualizar(dados => semPedidoCancelado(dados, id), { revalidate: false })
						},
						recarregar: () => relerComResultado(leitura.caminho, leitura.atualizar, ler),
						fechar,
						avisar,
					},
					cancelar,
				)

				expect(cancelar).toHaveBeenCalledWith('v1')
				expect(cancelar).toHaveBeenCalledTimes(1)
				expect(ler).toHaveBeenCalledTimes(1)
				expect((await leitura.lerCache())?.[campo]).toEqual([{ id: 'v2' }])
				expect(fechar).toHaveBeenCalledTimes(1)
				expect(avisar).toHaveBeenCalledWith(
					`O pedido de Declaração do empregador foi cancelado.${falha ? ' Não foi possível atualizar a tela. Atualize a página.' : ''}`,
				)
			})
		}
	}

	for (const { status, codigo } of recusas) {
		it(`${status}: DELETE recusado não retira o pedido do cache nem avisa sucesso`, async () => {
			const erro = new ErroDaApi(status, codigo)
			const tela = {
				removerDaLista: mock(async (_id: string) => {}),
				recarregar: mock(async () => true),
				fechar: mock(() => {}),
				avisar: mock((_texto: string) => {}),
			}
			await expect(
				cancelarPedidoEAtualizar({ id: 'v1', nome: 'Declaração' }, tela, async () => {
					throw erro
				}),
			).rejects.toBe(erro)
			expect(tela.removerDaLista).not.toHaveBeenCalled()
			expect(tela.recarregar).not.toHaveBeenCalled()
			expect(tela.fechar).not.toHaveBeenCalled()
			expect(tela.avisar).not.toHaveBeenCalled()
		})
	}

	it('sem dado no cache, remover o pedido não inventa uma lista nem um sinal de suporte da API', () => {
		expect(semPedidoCancelado(undefined, 'v1')).toBeUndefined()
		expect(semPedidoCancelado({}, 'v1')).toEqual({})
	})
})
