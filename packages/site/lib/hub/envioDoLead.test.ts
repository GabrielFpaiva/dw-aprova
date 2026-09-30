import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	avisoDoEnvio,
	corretoresQueCasam,
	enviadosNoPrazo,
	envioComLinhaVelha,
	mensagemDaResposta,
	mensagemDoEnvio,
	podeEnviarAgora,
	prazoRestante,
	rotuloDoEnvio,
	situacaoNaTela,
	textoDoEnvio,
} from './envioDoLead'

const AGORA = new Date('2026-09-30T17:00:00.000Z') // 14:00 em Fortaleza
const depois = (ms: number) => new Date(AGORA.getTime() + ms)
const erro = (codigo: string) => new ErroDaApi(409, codigo)

describe('hub · envio do lead ao corretor (task 63)', () => {
	describe('A02: a situação do envio', () => {
		const aguardando = { situacao: 'AGUARDANDO' as const, corretor: 'Rafael Lima', expiraEm: depois(60_000) }

		it('aguardando mostra o corretor e até que horas; o prazo que passou na tela vira expirado', () => {
			expect(textoDoEnvio(aguardando, AGORA)).toBe('Aguardando Rafael Lima · até 14:01')
			expect(situacaoNaTela(aguardando, depois(59_999))).toBe('AGUARDANDO')
			expect(situacaoNaTela(aguardando, depois(60_000))).toBe('EXPIRADO')
			expect(textoDoEnvio(aguardando, depois(60_000))).toBe('Rafael Lima não respondeu a tempo')
		})

		it('recusado diz quem recusou; sem envio, nada', () => {
			expect(textoDoEnvio({ ...aguardando, situacao: 'RECUSADO' }, AGORA)).toBe('Rafael Lima recusou')
			expect(textoDoEnvio(null, AGORA)).toBeNull()
			expect(situacaoNaTela(null, AGORA)).toBeNull()
		})

		it('o expiraEm como texto (o JSON da API) vale o mesmo que Date', () => {
			expect(situacaoNaTela({ ...aguardando, expiraEm: depois(1).toISOString() }, AGORA)).toBe('AGUARDANDO')
		})

		it('pode enviar sem envio aguardando, ou quando o prazo passou na tela', () => {
			expect(podeEnviarAgora({ podeEnviar: true, envio: null }, AGORA)).toBe(true)
			expect(podeEnviarAgora({ podeEnviar: false, envio: aguardando }, AGORA)).toBe(false)
			expect(podeEnviarAgora({ podeEnviar: false, envio: aguardando }, depois(60_000))).toBe(true)
		})

		it('o rótulo é "Enviar" sem responsável e "Redistribuir" com', () => {
			expect(rotuloDoEnvio(null)).toBe('Enviar')
			expect(rotuloDoEnvio('c1')).toBe('Redistribuir')
		})
	})

	describe('a busca do corretor', () => {
		const equipe = [
			{ id: 'a', nome: 'Rafael Lima', email: 'rafael@dw.com.br' },
			{ id: 'b', nome: 'Márcia Souza', email: 'marcia.souza@dw.com.br' },
			{ id: 'c', nome: 'Júlio César', email: 'julio@dw.com.br', creci: 'CRECI-PB 12345' },
		]

		it('sem texto, todos menos o responsável', () => {
			expect(corretoresQueCasam(equipe, '  ', 'a').map(c => c.id)).toEqual(['b', 'c'])
			expect(corretoresQueCasam(equipe, '').map(c => c.id)).toEqual(['a', 'b', 'c'])
		})

		it('pelo nome sem acento e sem caixa, pelo e-mail e pelo CRECI quando vier (task 64)', () => {
			expect(corretoresQueCasam(equipe, 'marcia').map(c => c.id)).toEqual(['b'])
			expect(corretoresQueCasam(equipe, 'JÚLIO').map(c => c.id)).toEqual(['c'])
			expect(corretoresQueCasam(equipe, 'rafael@').map(c => c.id)).toEqual(['a'])
			expect(corretoresQueCasam(equipe, '12345').map(c => c.id)).toEqual(['c'])
			expect(corretoresQueCasam(equipe, 'ninguém')).toEqual([])
		})
	})

	describe('as recusas do envio', () => {
		it('a linha velha relê e fecha: outro envio, fora da fila, lead que sumiu', () => {
			for (const codigo of ['ENVIO_EM_ANDAMENTO', 'LEAD_FORA_DA_FILA', 'LEAD_NAO_ENCONTRADO'])
				expect(envioComLinhaVelha(erro(codigo))).toBe(true)
			expect(envioComLinhaVelha(erro('CORRETOR_INVALIDO'))).toBe(false)
			expect(envioComLinhaVelha(new Error('rede'))).toBe(false)
		})

		it('cada código tem o seu texto, e o desconhecido cai no genérico', () => {
			expect(mensagemDoEnvio(erro('ENVIO_EM_ANDAMENTO'))).toBe(
				'Este lead já foi enviado a um corretor, que ainda tem tempo para aceitar.',
			)
			expect(mensagemDoEnvio(erro('JA_E_O_RESPONSAVEL'))).toBe('Este corretor já é o responsável pelo lead.')
			expect(mensagemDoEnvio(erro('CORRETOR_INVALIDO'))).toBe(
				'Este corretor não está mais ativo. Escolha outro.',
			)
			expect(mensagemDoEnvio(erro('OUTRA_COISA'))).toBe(
				'Não foi possível enviar o lead agora. Tente de novo.',
			)
		})

		it('o aviso de sucesso diz o prazo', () => {
			expect(avisoDoEnvio('Rafael Lima')).toBe('Lead enviado a Rafael Lima. Ele tem 5 minutos para aceitar.')
		})
	})

	describe('B02: os envios esperando o corretor', () => {
		it('só os que ainda estão no prazo pelo relógio da tela', () => {
			const enviados = [
				{ envioId: 'vivo', expiraEm: depois(1) },
				{ envioId: 'no limite', expiraEm: AGORA },
				{ envioId: 'passado', expiraEm: depois(-1).toISOString() },
			]
			expect(enviadosNoPrazo(enviados, AGORA).map(e => e.envioId)).toEqual(['vivo'])
		})

		it('o prazo em minutos e, no último minuto, em segundos', () => {
			expect(prazoRestante(depois(4 * 60_000 + 10_000), AGORA)).toBe('expira em 5 min')
			expect(prazoRestante(depois(60_000), AGORA)).toBe('expira em 1 min')
			expect(prazoRestante(depois(35_000), AGORA)).toBe('expira em 35 s')
			expect(prazoRestante(depois(-1), AGORA)).toBe('expirou')
		})

		it('as recusas do aceite e da recusa têm texto próprio', () => {
			expect(mensagemDaResposta(erro('ENVIO_EXPIRADO'))).toBe(
				'O prazo de 5 minutos deste envio acabou, e o lead voltou ao Gerente.',
			)
			expect(mensagemDaResposta(erro('ENVIO_JA_RESPONDIDO'))).toBe('Este envio já foi respondido.')
			expect(mensagemDaResposta(erro('ENVIO_NAO_ENCONTRADO'))).toBe('Este envio não está mais com você.')
			expect(mensagemDaResposta(erro('LEAD_FORA_DA_FILA'))).toBe(
				'Este lead saiu da fila do Gerente: abriu negociação ou foi encerrado.',
			)
		})
	})
})
