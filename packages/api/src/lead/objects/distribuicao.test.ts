import { describe, expect, it } from 'bun:test'
import { SituacaoDoEnvio } from '@lead/enums'
import {
	cobrancaDevida,
	type EnvioNaDistribuicao,
	type LeadNaDistribuicao,
	proximoPassoDaDistribuicao,
	situacaoNaDistribuicao,
} from './distribuicao'
import { REGRAS_DA_DISTRIBUICAO_PADRAO as REGRAS } from './RegrasDaDistribuicao'

const em = (texto: string) => new Date(`${texto}-03:00`)
const DE_DIA = em('2026-12-10T10:00:00')
const DE_NOITE = em('2026-12-10T22:00:00')

/** Os candidatos livres (sem envio esperando), na ordem do rodízio. */
const livres = (...ids: string[]) => ids.map(id => ({ id, ocupado: false }))

const lead = (dados: Partial<LeadNaDistribuicao> = {}): LeadNaDistribuicao => ({
	clienteId: null,
	entrouEm: DE_DIA,
	naFila: true,
	semResponsavel: true,
	movidoPelaGerente: false,
	corretorDoLinkId: null,
	envios: [],
	...dados,
})
const envio = (
	corretorId: string,
	situacao: SituacaoDoEnvio,
	dados: Partial<EnvioNaDistribuicao> = {},
): EnvioNaDistribuicao => ({
	id: `envio-${corretorId}`,
	corretorId,
	automatico: true,
	situacao,
	corretorAtivo: true,
	...dados,
})

describe('distribuição · quem recebe', () => {
	it('o primeiro do rodízio recebe', () => {
		expect(proximoPassoDaDistribuicao(lead(), livres('ana', 'bia'), DE_DIA, REGRAS)).toMatchObject({
			tipo: 'ENVIAR',
			corretorId: 'ana',
			tentativa: 1,
			doLink: false,
		})
	})

	it('o corretor do link recebe primeiro, se está no rodízio', () => {
		expect(
			proximoPassoDaDistribuicao(lead({ corretorDoLinkId: 'bia' }), livres('ana', 'bia'), DE_DIA, REGRAS),
		).toMatchObject({
			tipo: 'ENVIAR',
			corretorId: 'bia',
			doLink: true,
		})
	})

	it('o corretor do link fora do rodízio (desligado ou inativo) não recebe: vai o rodízio', () => {
		expect(
			proximoPassoDaDistribuicao(lead({ corretorDoLinkId: 'caio' }), livres('ana'), DE_DIA, REGRAS),
		).toMatchObject({
			corretorId: 'ana',
			doLink: false,
		})
	})

	it('quem já recebeu este lead não recebe de novo', () => {
		const l = lead({ corretorDoLinkId: 'bia', envios: [envio('bia', SituacaoDoEnvio.RECUSADO)] })
		expect(proximoPassoDaDistribuicao(l, livres('bia', 'ana'), DE_DIA, REGRAS)).toMatchObject({
			corretorId: 'ana',
			tentativa: 2,
		})
	})
})

describe('distribuição · prazo, tentativas e devolução', () => {
	it('envio aguardando espera os minutos dele', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO)] })
		expect(proximoPassoDaDistribuicao(l, livres('bia'), DE_DIA, REGRAS)).toEqual({
			tipo: 'ESPERAR',
			motivo: 'AGUARDANDO_ACEITE',
		})
	})

	it('expirou ou recusou: vai ao próximo', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaDistribuicao(l, livres('ana', 'bia'), DE_DIA, REGRAS)).toMatchObject({
			corretorId: 'bia',
			tentativa: 2,
		})
	})

	it('três tentativas sem aceite: devolve à gerente', () => {
		const l = lead({
			envios: [
				envio('ana', SituacaoDoEnvio.EXPIRADO),
				envio('bia', SituacaoDoEnvio.RECUSADO),
				envio('caio', SituacaoDoEnvio.EXPIRADO),
			],
		})
		expect(proximoPassoDaDistribuicao(l, livres('davi'), DE_DIA, REGRAS)).toEqual({
			tipo: 'DEVOLVER',
			tentativas: 3,
			encerrarEnvioId: null,
		})
	})

	it('o número de tentativas vem das regras', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaDistribuicao(l, livres('bia'), DE_DIA, { ...REGRAS, tentativas: 1 })).toMatchObject({
			tipo: 'DEVOLVER',
		})
	})

	it('acabaram os disponíveis antes das três: devolve', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaDistribuicao(l, livres('ana'), DE_DIA, REGRAS)).toMatchObject({
			tipo: 'DEVOLVER',
			tentativas: 1,
		})
	})

	it('ninguém recebendo e nenhuma tentativa: espera 10 minutos do horário e devolve à gerente', () => {
		const l = lead({ entrouEm: em('2026-12-10T09:55:00') })
		expect(proximoPassoDaDistribuicao(l, livres(), em('2026-12-10T10:04:00'), REGRAS)).toEqual({
			tipo: 'ESPERAR',
			motivo: 'NINGUEM_DISPONIVEL',
		})
		expect(proximoPassoDaDistribuicao(l, livres(), em('2026-12-10T10:05:00'), REGRAS)).toEqual({
			tipo: 'DEVOLVER',
			tentativas: 0,
			encerrarEnvioId: null,
		})
	})

	it('o lead da noite sem ninguém às 8h conta os 10 minutos a partir da abertura', () => {
		const l = lead({ entrouEm: em('2026-12-10T22:30:00') })
		expect(proximoPassoDaDistribuicao(l, livres(), em('2026-12-11T08:09:00'), REGRAS)).toMatchObject({
			tipo: 'ESPERAR',
		})
		expect(proximoPassoDaDistribuicao(l, livres(), em('2026-12-11T08:10:00'), REGRAS)).toMatchObject({
			tipo: 'DEVOLVER',
		})
	})
})

describe('distribuição · horário', () => {
	it('o lead da noite espera', () => {
		expect(proximoPassoDaDistribuicao(lead(), livres('ana'), DE_NOITE, REGRAS)).toEqual({
			tipo: 'ESPERAR',
			motivo: 'FORA_DO_HORARIO',
		})
	})

	it('e sai às 8h', () => {
		expect(
			proximoPassoDaDistribuicao(lead(), livres('ana'), em('2026-12-11T08:00:00'), REGRAS),
		).toMatchObject({
			tipo: 'ENVIAR',
		})
	})

	it('o envio que expira depois das 20h espera a manhã para o próximo', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaDistribuicao(l, livres('bia'), em('2026-12-10T20:03:00'), REGRAS)).toMatchObject({
			tipo: 'ESPERAR',
		})
	})
})

describe('distribuição · corretor desativado ou que se desligou com envio em aberto', () => {
	it('desativado: o envio dele se encerra e o lead vai ao próximo sem esperar o prazo', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO, { corretorAtivo: false })] })
		expect(proximoPassoDaDistribuicao(l, livres('bia'), DE_DIA, REGRAS)).toEqual({
			tipo: 'ENVIAR',
			corretorId: 'bia',
			tentativa: 2,
			doLink: false,
			encerrarEnvioId: 'envio-ana',
		})
	})

	it('desligou-se do rodízio mas segue ativo: o envio aberto continua valendo até o prazo', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO)] })
		expect(proximoPassoDaDistribuicao(l, livres('bia'), DE_DIA, REGRAS)).toMatchObject({ tipo: 'ESPERAR' })
	})

	it('N3 · desativado, e quem falta tentar está travado ou ocupado: o lead espera a vez, sem voltar à gerente', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO, { corretorAtivo: false })] })
		for (const bia of [
			{ id: 'bia', ocupado: false, travado: true },
			{ id: 'bia', ocupado: true },
		]) {
			expect(proximoPassoDaDistribuicao(l, [bia], DE_DIA, REGRAS)).toEqual({
				tipo: 'ESPERAR',
				motivo: 'NA_FILA',
			})
		}
	})

	it('desativado fora do horário: o envio se encerra e o lead volta à gerente', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO, { corretorAtivo: false })] })
		expect(proximoPassoDaDistribuicao(l, livres('bia'), DE_NOITE, REGRAS)).toMatchObject({
			tipo: 'DEVOLVER',
			encerrarEnvioId: 'envio-ana',
		})
	})
})

describe('distribuição · quando sai', () => {
	it('aceito: sai como ACEITO, com o envio', () => {
		const l = lead({ semResponsavel: false, envios: [envio('ana', SituacaoDoEnvio.ACEITO)] })
		expect(proximoPassoDaDistribuicao(l, livres(), DE_DIA, REGRAS)).toEqual({
			tipo: 'ENCERRAR',
			desfecho: 'ACEITO',
			envioAceitoId: 'envio-ana',
		})
	})

	it('a gerente mandou à mão: sai como MANUAL', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO, { automatico: false })] })
		expect(proximoPassoDaDistribuicao(l, livres('bia'), DE_DIA, REGRAS)).toMatchObject({
			tipo: 'ENCERRAR',
			desfecho: 'MANUAL',
		})
	})

	it('a gerente já tinha mexido nele ou no lead fundido nele (N6, revisão 2 da #439): sai como MANUAL', () => {
		expect(
			proximoPassoDaDistribuicao(lead({ movidoPelaGerente: true }), livres('bia'), DE_DIA, REGRAS),
		).toMatchObject({ tipo: 'ENCERRAR', desfecho: 'MANUAL' })
	})

	it('aceito antes de a gerente mexer: o aceite vale, e a cobrança segue', () => {
		const l = lead({ movidoPelaGerente: true, envios: [envio('ana', SituacaoDoEnvio.ACEITO)] })
		expect(proximoPassoDaDistribuicao(l, livres('bia'), DE_DIA, REGRAS)).toMatchObject({ desfecho: 'ACEITO' })
	})

	it('ganhou corretor por outro caminho: sai como MANUAL', () => {
		expect(
			proximoPassoDaDistribuicao(lead({ semResponsavel: false }), livres('bia'), DE_DIA, REGRAS),
		).toMatchObject({
			desfecho: 'MANUAL',
		})
	})

	it('saiu da fila: sai calada', () => {
		expect(proximoPassoDaDistribuicao(lead({ naFila: false }), livres('bia'), DE_DIA, REGRAS)).toMatchObject({
			desfecho: 'FORA_DA_FILA',
		})
	})
})

describe('cobrança do primeiro contato', () => {
	const aceitaEm = em('2026-12-10T10:00:00')

	it('antes de 1 h no horário, nada', () => {
		expect(
			cobrancaDevida({ aceitaEm, cobrado: false, gerenteAvisada: false }, em('2026-12-10T10:59:00'), REGRAS),
		).toMatchObject({
			cobrar: false,
			avisarGerente: false,
		})
	})

	it('com 1 h cobra o corretor, uma vez', () => {
		const agora = em('2026-12-10T11:00:00')
		expect(cobrancaDevida({ aceitaEm, cobrado: false, gerenteAvisada: false }, agora, REGRAS).cobrar).toBe(
			true,
		)
		expect(cobrancaDevida({ aceitaEm, cobrado: true, gerenteAvisada: false }, agora, REGRAS).cobrar).toBe(
			false,
		)
	})

	it('com 3 h avisa a gerente', () => {
		expect(
			cobrancaDevida({ aceitaEm, cobrado: true, gerenteAvisada: false }, em('2026-12-10T13:00:00'), REGRAS)
				.avisarGerente,
		).toBe(true)
	})

	it('aceito às 19h50 não é cobrado de noite: a 1 h fecha às 8h50', () => {
		const tarde = em('2026-12-10T19:50:00')
		const devida = (agora: Date) =>
			cobrancaDevida({ aceitaEm: tarde, cobrado: false, gerenteAvisada: false }, agora, REGRAS)
		expect(devida(em('2026-12-10T23:59:00')).cobrar).toBe(false)
		expect(devida(em('2026-12-11T08:49:00')).cobrar).toBe(false)
		expect(devida(em('2026-12-11T08:50:00')).cobrar).toBe(true)
		expect(devida(em('2026-12-11T10:49:00')).avisarGerente).toBe(false)
		expect(devida(em('2026-12-11T10:50:00')).avisarGerente).toBe(true)
	})
})

describe('distribuição · quem tem envio esperando não recebe outro (21/12)', () => {
	it('pula o ocupado e manda ao próximo livre', () => {
		const candidatos = [
			{ id: 'ana', ocupado: true },
			{ id: 'bia', ocupado: false },
		]
		expect(proximoPassoDaDistribuicao(lead(), candidatos, DE_DIA, REGRAS)).toMatchObject({
			tipo: 'ENVIAR',
			corretorId: 'bia',
		})
	})

	it('todos ocupados: o lead espera a vez na fila, sem prazo de "ninguém disponível"', () => {
		const ocupados = [
			{ id: 'ana', ocupado: true },
			{ id: 'bia', ocupado: true },
		]
		const l = lead({ entrouEm: em('2026-12-10T08:00:00') })
		expect(proximoPassoDaDistribuicao(l, ocupados, DE_DIA, REGRAS)).toEqual({
			tipo: 'ESPERAR',
			motivo: 'NA_FILA',
		})
	})

	it('o corretor do link ocupado não segura o lead: vai ao próximo livre', () => {
		const candidatos = [
			{ id: 'ana', ocupado: false },
			{ id: 'bia', ocupado: true },
		]
		expect(
			proximoPassoDaDistribuicao(lead({ corretorDoLinkId: 'bia' }), candidatos, DE_DIA, REGRAS),
		).toMatchObject({ tipo: 'ENVIAR', corretorId: 'ana', doLink: false })
	})

	it('quem já recebeu este lead não conta como "na fila": sem mais ninguém, devolve', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaDistribuicao(l, [{ id: 'ana', ocupado: true }], DE_DIA, REGRAS)).toMatchObject({
			tipo: 'DEVOLVER',
			tentativas: 1,
		})
	})
})

describe('situação do corretor na distribuição', () => {
	const horario = REGRAS
	it('sem pausa: recebendo no horário, fora do horário de noite', () => {
		expect(situacaoNaDistribuicao({ ate: null, por: null }, DE_DIA, horario)).toBe('RECEBENDO')
		expect(situacaoNaDistribuicao({ ate: null, por: null }, DE_NOITE, horario)).toBe('FORA_DO_HORARIO')
	})

	it('pausa em vigor diz quem pausou; a que passou da hora não vale', () => {
		const ate = em('2026-12-10T11:00:00')
		expect(situacaoNaDistribuicao({ ate, por: 'CORRETOR' }, DE_DIA, horario)).toBe('PAUSADO_POR_ELE')
		expect(situacaoNaDistribuicao({ ate, por: 'GERENTE' }, DE_DIA, horario)).toBe('PAUSADO_PELA_GERENTE')
		expect(situacaoNaDistribuicao({ ate, por: 'AUTOMATICA' }, DE_DIA, horario)).toBe('PAUSADO_SOZINHO')
		expect(situacaoNaDistribuicao({ ate, por: 'AUTOMATICA' }, em('2026-12-10T11:00:00'), horario)).toBe(
			'RECEBENDO',
		)
	})
})
