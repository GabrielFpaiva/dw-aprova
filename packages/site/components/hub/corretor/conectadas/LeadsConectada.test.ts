import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { ErroDaApi } from '@/lib/hub/api'
import { textoDoEnvioEncerrado } from '@/lib/hub/envioDoLead'
import { useBuscaNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { clicar, esperar, montarSemDom, porSlot, propsDoTipo } from '@/lib/testes/semDom'
import { BarraDeFiltros } from '../../BarraDeFiltros'
import { Busca } from '../../Busca'
import { LeadsDoCorretor } from '../Leads'
import { Padrao } from '../Leads.stories'
import {
	AVISO_VELHO,
	comoOEnvioAcabou,
	confirmarLiberacao,
	JA_NA_SUA_FILA,
	rotuloDoContato,
} from './LeadsConectada'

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

describe('corretor/conectadas/LeadsConectada · a busca da barra (125-A, C-8)', () => {
	/**
	 * A B02 não tem dimensões: o "Limpar tudo" só zera a busca. O campo é o do `useBuscaNaUrl`, que manda o texto à URL
	 * 300 ms depois de parar de digitar: sem o `aoMudar('')` da barra, o campo ficava com o texto e a URL o ganhava.
	 */
	it('digitar e limpar em menos de 300 ms não traz a busca velha', async () => {
		const trocar = mock((_mudancas: Record<string, string | null | undefined>) => {})
		// a tela conectada: o hook da busca na URL, a B02 com as props que a conectada dá, e a barra que ela monta
		const tela = montarSemDom(() => {
			const busca = useBuscaNaUrl(new URLSearchParams(), trocar)
			const b02 = LeadsDoCorretor({
				...(Padrao.args as ComponentProps<typeof LeadsDoCorretor>),
				busca: busca.texto,
				aoBuscar: busca.aoMudar,
				aoTrocarFiltros: trocar,
			})
			const barra = propsDoTipo(b02, BarraDeFiltros)
			if (!barra) throw new Error('a B02 não montou a BarraDeFiltros')
			return BarraDeFiltros(barra)
		}, {})
		const campo = () => propsDoTipo(tela.arvore, Busca)

		campo()?.aoMudar?.('ana')
		expect(campo()?.valor).toBe('ana')
		clicar(porSlot(tela.arvore, 'limpar-tudo')[0])
		await esperar(450)

		expect(campo()?.valor).toBe('')
		expect(trocar.mock.calls.filter(([mudancas]) => mudancas.busca)).toEqual([])
		tela.desmontar()
	})
})

describe('como o envio acabou, sem resposta desta tela (task 130.7)', () => {
	const envio = { leadId: 'l1' }

	it('o lead já é dele: não diz que voltou ao Gerente, nem com o prazo vencido', async () => {
		const ler = async () => ({ leads: [{ id: 'l1' }] })
		expect(await comoOEnvioAcabou(envio, 'expirou', ler)).toBe(JA_NA_SUA_FILA)
		expect(await comoOEnvioAcabou(envio, 'saiu', ler)).toBe(JA_NA_SUA_FILA)
	})

	it('pergunta por aquele lead, sem o recorte da tela', async () => {
		const pedidos: string[] = []
		await comoOEnvioAcabou(envio, 'saiu', async caminho => {
			pedidos.push(caminho)
			return { leads: [] }
		})
		expect(pedidos).toHaveLength(1)
		const url = new URL(pedidos[0] as string, 'http://x')
		expect([...url.searchParams]).toEqual([['lead', 'l1']])
	})

	it('o lead não é dele: cada fim com o seu texto', async () => {
		const ler = async () => ({ leads: [] })
		expect(await comoOEnvioAcabou(envio, 'expirou', ler)).toBe(textoDoEnvioEncerrado('ENVIO_EXPIRADO'))
		expect(await comoOEnvioAcabou(envio, 'saiu', ler)).toBe('Este envio não está mais com você.')
	})

	it('a API de antes ignora o `lead` e manda a primeira página: não afirma para onde ele foi', async () => {
		const ler = async () => ({ leads: [{ id: 'l0' }] })
		expect(await comoOEnvioAcabou(envio, 'expirou', ler)).toBe(AVISO_VELHO)
	})

	it('a conferência falhou: não afirma para onde o lead foi', async () => {
		const ler = async () => {
			throw new Error('sem rede')
		}
		expect(await comoOEnvioAcabou(envio, 'expirou', ler)).toBe(AVISO_VELHO)
	})
})
