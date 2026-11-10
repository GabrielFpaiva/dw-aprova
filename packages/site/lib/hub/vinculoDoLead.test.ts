import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	avisoDoVinculo,
	caminhoDoVinculo,
	corpoDoVinculo,
	erroDoCpfDoVinculo,
	linhaDoVinculoAberto,
	mensagemDoVinculo,
	podeInformarCpf,
	podeVincularAgora,
	vinculoComLinhaVelha,
} from './vinculoDoLead'

const AGORA = new Date('2026-09-30T17:00:00.000Z')
const erro = (codigo: string) => new ErroDaApi(409, codigo)

describe('hub · vínculo do lead da captura ao cliente (task 75)', () => {
	it('a ação só no lead da captura, com a API que a conhece, e sem envio aguardando', () => {
		const captura = { clienteId: null, podeVincular: true, envio: null }
		expect(podeVincularAgora(captura, AGORA)).toBe(true)
		expect(podeVincularAgora({ ...captura, clienteId: 'c1' }, AGORA)).toBe(false)
		// a API de antes não manda o campo, e não tem a rota
		expect(podeVincularAgora({ clienteId: null }, AGORA)).toBe(false)

		const aguardando = {
			clienteId: null,
			podeVincular: false,
			envio: {
				situacao: 'AGUARDANDO' as const,
				corretor: 'Rafael',
				expiraEm: new Date(AGORA.getTime() + 60_000),
			},
		}
		expect(podeVincularAgora(aguardando, AGORA)).toBe(false)
		// o prazo passou no relógio da tela: volta, como o "Enviar"
		expect(podeVincularAgora(aguardando, new Date(AGORA.getTime() + 60_000))).toBe(true)
	})

	/**
	 * Review da #194, a regra do envio na #192: a lista filtrada não é a fila. O lead triado por outro Gerente
	 * sai de `?triagem=NAO_TRIADO` e continua vinculável; o diálogo fechava dizendo que ele "saiu da fila,
	 * ganhou cliente ou foi enviado", as três coisas falsas.
	 */
	it('o lead que só saiu da lista filtrada segura o diálogo com a última linha vista', () => {
		const aguardando = {
			situacao: 'AGUARDANDO' as const,
			corretor: 'Rafael',
			expiraEm: new Date(AGORA.getTime() + 60_000),
		}
		const linha: {
			id: string
			clienteId: string | null
			podeVincular: boolean
			envio: typeof aguardando | null
		} = {
			id: 'l1',
			clienteId: null,
			podeVincular: true,
			envio: null,
		}
		const aberto = { leadId: 'l1', linha }

		expect(linhaDoVinculoAberto(aberto, [], false, AGORA)).toBe(linha)
		// a lista é a fila inteira: sumiu dela, saiu da fila
		expect(linhaDoVinculoAberto(aberto, [], true, AGORA)).toBeNull()
		// ainda listado, vale a linha relida: com cliente ou com envio aguardando, fecha
		expect(linhaDoVinculoAberto(aberto, [{ ...linha, clienteId: 'c1' }], false, AGORA)).toBeNull()
		expect(
			linhaDoVinculoAberto(aberto, [{ ...linha, podeVincular: false, envio: aguardando }], false, AGORA),
		).toBeNull()
		const relida = { ...linha, podeVincular: true }
		expect(linhaDoVinculoAberto(aberto, [relida], false, AGORA)).toBe(relida)
	})

	it('o corpo leva o cliente da sugestão ou o CPF só com os dígitos', () => {
		expect(caminhoDoVinculo('l1')).toBe('/leads/l1/vinculo')
		expect(corpoDoVinculo({ clienteId: 'c1' })).toEqual({ clienteId: 'c1' })
		expect(corpoDoVinculo({ cpf: '529.982.247-25' })).toEqual({ cpf: '52998224725' })
	})

	it('o CPF passa pela régua do cadastro antes de ir à API', () => {
		expect(erroDoCpfDoVinculo('529.982.247-25')).toBeUndefined()
		expect(erroDoCpfDoVinculo('529.982.247-2')).toBe('CPF incompleto. Confira os 11 dígitos.')
		expect(erroDoCpfDoVinculo('111.111.111-12')).toBe('CPF inválido. Confira os números.')
	})

	it('as recusas de linha velha relêem e fecham; a do corretor do cliente fica no diálogo', () => {
		for (const codigo of [
			'LEAD_JA_VINCULADO',
			'LEAD_FORA_DA_FILA',
			'LEAD_NAO_ENCONTRADO',
			'ENVIO_EM_ANDAMENTO',
			'RESPONSAVEL_MUDOU',
		]) {
			expect(vinculoComLinhaVelha(erro(codigo))).toBe(true)
		}
		expect(vinculoComLinhaVelha(erro('CLIENTE_DE_OUTRO_CORRETOR'))).toBe(false)
		expect(mensagemDoVinculo(erro('CLIENTE_DE_OUTRO_CORRETOR'))).toContain(
			'Envie o lead ao corretor do cliente',
		)
		expect(mensagemDoVinculo(erro('CODIGO_NOVO'))).toBe('Não foi possível vincular agora. Tente de novo.')
	})

	it('o aviso diz o que aconteceu com o cliente', () => {
		expect(avisoDoVinculo({ clienteNovo: true, fundido: false })).toContain('cadastrado')
		expect(avisoDoVinculo({ clienteNovo: false, fundido: true })).toContain('unido')
		expect(avisoDoVinculo({ clienteNovo: false, fundido: false })).toBe('Lead vinculado ao cliente.')
	})
})

/** Pedido de 04/11: o corretor completa o CPF do lead sem cliente de que é responsável. */
describe('hub · o corretor informa o CPF do lead', () => {
	it('só no lead sem cliente que ainda está na fila (não encerrado)', () => {
		expect(podeInformarCpf({ clienteId: null, estado: 'NOVO' })).toBe(true)
		expect(podeInformarCpf({ clienteId: null, estado: 'EM_AVALIACAO' })).toBe(true)
		expect(podeInformarCpf({ clienteId: null, estado: 'SEM_POSSIBILIDADE' })).toBe(false)
		expect(podeInformarCpf({ clienteId: 'c-1', estado: 'NOVO' })).toBe(false)
	})

	it('o CPF de cliente fora da carteira manda falar com o Gerente, sem dizer de quem é', () => {
		expect(mensagemDoVinculo(erro('CLIENTE_FORA_DA_CARTEIRA'))).toBe(
			'Este CPF é de um cliente fora da sua carteira. Fale com o Gerente.',
		)
	})
})
