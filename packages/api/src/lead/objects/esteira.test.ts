import { describe, expect, it } from 'bun:test'
import { SituacaoDoEnvio } from '@lead/enums'
import { cobrancaDevida, type EnvioNaEsteira, type LeadNaEsteira, proximoPassoDaEsteira } from './esteira'
import { REGRAS_DA_ESTEIRA_PADRAO as REGRAS } from './RegrasDaEsteira'

const em = (texto: string) => new Date(`${texto}-03:00`)
const DE_DIA = em('2026-12-10T10:00:00')
const DE_NOITE = em('2026-12-10T22:00:00')

const lead = (dados: Partial<LeadNaEsteira> = {}): LeadNaEsteira => ({
	clienteId: null,
	naFila: true,
	semResponsavel: true,
	corretorDoLinkId: null,
	envios: [],
	...dados,
})
const envio = (
	corretorId: string,
	situacao: SituacaoDoEnvio,
	dados: Partial<EnvioNaEsteira> = {},
): EnvioNaEsteira => ({
	id: `envio-${corretorId}`,
	corretorId,
	automatico: true,
	situacao,
	corretorAtivo: true,
	...dados,
})

describe('esteira · quem recebe', () => {
	it('o primeiro do rodízio recebe', () => {
		expect(proximoPassoDaEsteira(lead(), ['ana', 'bia'], DE_DIA, REGRAS)).toMatchObject({
			tipo: 'ENVIAR',
			corretorId: 'ana',
			tentativa: 1,
			doLink: false,
		})
	})

	it('o corretor do link recebe primeiro, se está no rodízio', () => {
		expect(
			proximoPassoDaEsteira(lead({ corretorDoLinkId: 'bia' }), ['ana', 'bia'], DE_DIA, REGRAS),
		).toMatchObject({
			tipo: 'ENVIAR',
			corretorId: 'bia',
			doLink: true,
		})
	})

	it('o corretor do link fora do rodízio (desligado ou inativo) não recebe: vai o rodízio', () => {
		expect(proximoPassoDaEsteira(lead({ corretorDoLinkId: 'caio' }), ['ana'], DE_DIA, REGRAS)).toMatchObject({
			corretorId: 'ana',
			doLink: false,
		})
	})

	it('quem já recebeu este lead não recebe de novo', () => {
		const l = lead({ corretorDoLinkId: 'bia', envios: [envio('bia', SituacaoDoEnvio.RECUSADO)] })
		expect(proximoPassoDaEsteira(l, ['bia', 'ana'], DE_DIA, REGRAS)).toMatchObject({
			corretorId: 'ana',
			tentativa: 2,
		})
	})
})

describe('esteira · prazo, tentativas e devolução', () => {
	it('envio aguardando espera os minutos dele', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO)] })
		expect(proximoPassoDaEsteira(l, ['bia'], DE_DIA, REGRAS)).toEqual({
			tipo: 'ESPERAR',
			motivo: 'AGUARDANDO_ACEITE',
		})
	})

	it('expirou ou recusou: vai ao próximo', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaEsteira(l, ['ana', 'bia'], DE_DIA, REGRAS)).toMatchObject({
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
		expect(proximoPassoDaEsteira(l, ['davi'], DE_DIA, REGRAS)).toEqual({
			tipo: 'DEVOLVER',
			tentativas: 3,
			encerrarEnvioId: null,
		})
	})

	it('o número de tentativas vem das regras', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaEsteira(l, ['bia'], DE_DIA, { ...REGRAS, tentativas: 1 })).toMatchObject({
			tipo: 'DEVOLVER',
		})
	})

	it('acabaram os disponíveis antes das três: devolve', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaEsteira(l, ['ana'], DE_DIA, REGRAS)).toMatchObject({
			tipo: 'DEVOLVER',
			tentativas: 1,
		})
	})

	it('ninguém no rodízio e nenhuma tentativa: espera alguém ligar', () => {
		expect(proximoPassoDaEsteira(lead(), [], DE_DIA, REGRAS)).toEqual({
			tipo: 'ESPERAR',
			motivo: 'NINGUEM_DISPONIVEL',
		})
	})
})

describe('esteira · horário', () => {
	it('o lead da noite espera', () => {
		expect(proximoPassoDaEsteira(lead(), ['ana'], DE_NOITE, REGRAS)).toEqual({
			tipo: 'ESPERAR',
			motivo: 'FORA_DO_HORARIO',
		})
	})

	it('e sai às 8h', () => {
		expect(proximoPassoDaEsteira(lead(), ['ana'], em('2026-12-11T08:00:00'), REGRAS)).toMatchObject({
			tipo: 'ENVIAR',
		})
	})

	it('o envio que expira depois das 20h espera a manhã para o próximo', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.EXPIRADO)] })
		expect(proximoPassoDaEsteira(l, ['bia'], em('2026-12-10T20:03:00'), REGRAS)).toMatchObject({
			tipo: 'ESPERAR',
		})
	})
})

describe('esteira · corretor desativado ou que se desligou com envio em aberto', () => {
	it('desativado: o envio dele se encerra e o lead vai ao próximo sem esperar o prazo', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO, { corretorAtivo: false })] })
		expect(proximoPassoDaEsteira(l, ['bia'], DE_DIA, REGRAS)).toEqual({
			tipo: 'ENVIAR',
			corretorId: 'bia',
			tentativa: 2,
			doLink: false,
			encerrarEnvioId: 'envio-ana',
		})
	})

	it('desligou-se do rodízio mas segue ativo: o envio aberto continua valendo até o prazo', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO)] })
		expect(proximoPassoDaEsteira(l, ['bia'], DE_DIA, REGRAS)).toMatchObject({ tipo: 'ESPERAR' })
	})

	it('desativado fora do horário: o envio se encerra e o lead volta à gerente', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO, { corretorAtivo: false })] })
		expect(proximoPassoDaEsteira(l, ['bia'], DE_NOITE, REGRAS)).toMatchObject({
			tipo: 'DEVOLVER',
			encerrarEnvioId: 'envio-ana',
		})
	})
})

describe('esteira · quando sai', () => {
	it('aceito: sai como ACEITO, com o envio', () => {
		const l = lead({ semResponsavel: false, envios: [envio('ana', SituacaoDoEnvio.ACEITO)] })
		expect(proximoPassoDaEsteira(l, [], DE_DIA, REGRAS)).toEqual({
			tipo: 'ENCERRAR',
			desfecho: 'ACEITO',
			envioAceitoId: 'envio-ana',
		})
	})

	it('a gerente mandou à mão: sai como MANUAL', () => {
		const l = lead({ envios: [envio('ana', SituacaoDoEnvio.AGUARDANDO, { automatico: false })] })
		expect(proximoPassoDaEsteira(l, ['bia'], DE_DIA, REGRAS)).toMatchObject({
			tipo: 'ENCERRAR',
			desfecho: 'MANUAL',
		})
	})

	it('ganhou corretor por outro caminho: sai como MANUAL', () => {
		expect(proximoPassoDaEsteira(lead({ semResponsavel: false }), ['bia'], DE_DIA, REGRAS)).toMatchObject({
			desfecho: 'MANUAL',
		})
	})

	it('saiu da fila: sai calada', () => {
		expect(proximoPassoDaEsteira(lead({ naFila: false }), ['bia'], DE_DIA, REGRAS)).toMatchObject({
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
