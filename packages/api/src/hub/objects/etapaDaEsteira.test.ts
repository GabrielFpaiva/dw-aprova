import { describe, expect, it } from 'bun:test'
import {
	classificar,
	DIA_MS,
	type FatosDaPessoa,
	type MotivoDoCartao,
	type Posicao,
	type PrazosDaEsteira,
} from './etapaDaEsteira'

const AGORA = new Date('2026-12-22T15:00:00-03:00')
const HORA = 3_600_000
const antes = (ms: number) => new Date(AGORA.getTime() - ms)
const horas = (n: number) => antes(n * HORA)
const dias = (n: number) => antes(n * DIA_MS)
const PRAZOS: PrazosDaEsteira = {
	leadSemContatoDias: 2,
	clienteSemContatoDias: 7,
	processoParadoDias: 10,
}
const A = { id: 'a', nome: 'Ana' }
const B = { id: 'b', nome: 'Bruno' }

type Lead = NonNullable<FatosDaPessoa['lead']>
type Envio = NonNullable<FatosDaPessoa['envio']>
type Visita = NonNullable<FatosDaPessoa['visita']>
type Negociacao = NonNullable<FatosDaPessoa['negociacao']>
type Processo = NonNullable<FatosDaPessoa['processo']>
type FollowUp = NonNullable<FatosDaPessoa['followUp']>

const lead = (m: Partial<Lead> = {}): Lead => ({
	estado: 'NOVO',
	criadoEm: horas(1),
	atualizadoEm: horas(1),
	voltouEm: null,
	...m,
})
const envio = (m: Partial<Envio> = {}): Envio => ({
	situacao: 'AGUARDANDO',
	corretor: B,
	enviadoEm: horas(1),
	expiraEm: horas(-1),
	fim: horas(-1),
	distribuicao: null,
	...m,
})
const visita = (m: Partial<Visita> = {}): Visita => ({
	estado: 'AGENDADA',
	criadaEm: dias(3),
	inicioEm: horas(-24),
	fimEm: horas(-25),
	...m,
})
const negociacao = (m: Partial<Negociacao> = {}): Negociacao => ({
	viva: true,
	criadaEm: dias(2),
	movimentoEm: dias(1),
	...m,
})
const processo = (m: Partial<Processo> = {}): Processo => ({
	etapa: 'EM_ANALISE',
	movimentoEm: dias(1),
	encerradoEm: null,
	...m,
})
const followUp = (m: Partial<FollowUp> = {}): FollowUp => ({
	ativo: true,
	encerramento: null,
	criadoEm: dias(5),
	encerradoEm: null,
	retomado: false,
	...m,
})
const encerrado = (encerramento: 'SEM_INTERESSE' | 'RETOMOU', em = dias(4)) =>
	followUp({ ativo: false, encerramento, encerradoEm: em })

const fatos = (mudancas: Partial<FatosDaPessoa> = {}): FatosDaPessoa => ({
	lead: lead(),
	responsavel: null,
	envio: null,
	visita: null,
	negociacao: null,
	processo: null,
	documentosFaltando: 0,
	followUp: null,
	contratoEm: null,
	vinculadoEm: null,
	registroEm: horas(1),
	...mudancas,
})

const realizada = () => visita({ estado: 'REALIZADA', inicioEm: dias(2), fimEm: dias(2) })
const cancelada = (movimentoEm: Date) => negociacao({ viva: false, movimentoEm })

describe('classificar: a etapa', () => {
	const casos: [string, Partial<FatosDaPessoa>, object | null][] = [
		['lead novo sem responsável', {}, { coluna: 'TRIAGEM', motivo: 'CHEGOU', corretor: null }],
		[
			'envio recusado, sem responsável',
			{ envio: envio({ situacao: 'RECUSADO', fim: horas(1) }) },
			{ coluna: 'TRIAGEM', motivo: 'ENVIO_RECUSADO', corretor: B },
		],
		[
			'envio expirado, sem responsável',
			{ envio: envio({ situacao: 'EXPIRADO', fim: horas(1) }) },
			{ coluna: 'TRIAGEM', motivo: 'ENVIO_EXPIRADO', corretor: B },
		],
		[
			'envio aguardando',
			{ envio: envio() },
			{ coluna: 'CORRETOR', motivo: 'ESPERA_ACEITE', corretor: B, quando: horas(-1) },
		],
		[
			'envio a B aguardando, com responsável A',
			{ envio: envio(), responsavel: A },
			{ coluna: 'CORRETOR', motivo: 'ESPERA_ACEITE', corretor: B },
		],
		[
			'envio a B recusado, com responsável A',
			{ envio: envio({ situacao: 'RECUSADO', fim: horas(1) }), responsavel: A },
			{ coluna: 'CORRETOR', motivo: 'FALAR', corretor: A },
		],
		[
			'responsável e lead CONTATO_PENDENTE',
			{ responsavel: A, lead: lead({ estado: 'CONTATO_PENDENTE' }) },
			{ coluna: 'CORRETOR', motivo: 'FALAR' },
		],
		[
			'responsável e lead CONTATO_REALIZADO',
			{ responsavel: A, lead: lead({ estado: 'CONTATO_REALIZADO' }) },
			{ coluna: 'CORRETOR', motivo: 'COMBINAR_VISITA' },
		],
		[
			'visita AGENDADA futura',
			{ visita: visita() },
			{ coluna: 'VISITA', motivo: 'VISITA_MARCADA', quando: horas(-24) },
		],
		[
			'visita AGENDADA cujo fim passou',
			{ visita: visita({ inicioEm: horas(2), fimEm: horas(1) }) },
			{ coluna: 'VISITA', motivo: 'VISITA_SEM_RESULTADO', quando: horas(2) },
		],
		['visita REALIZADA, sem negociação', { visita: realizada() }, { coluna: 'VISITA', motivo: 'VISITOU' }],
		[
			'visita CANCELADA, lead ainda NOVO',
			{ responsavel: A, visita: visita({ estado: 'CANCELADA' }) },
			{ coluna: 'CORRETOR', motivo: 'REMARCAR_VISITA' },
		],
		[
			'visita NAO_COMPARECEU, lead ainda NOVO',
			{ responsavel: A, visita: visita({ estado: 'NAO_COMPARECEU' }) },
			{ coluna: 'CORRETOR', motivo: 'REMARCAR_VISITA' },
		],
		[
			'visita realizada e depois negociação cancelada',
			{ responsavel: A, visita: realizada(), negociacao: cancelada(dias(1)) },
			{ coluna: 'CORRETOR', motivo: 'NEGOCIACAO_CANCELADA' },
		],
		[
			'negociação cancelada entre a marcação e a visita realizada',
			{ responsavel: A, visita: realizada(), negociacao: cancelada(dias(2.5)) },
			{ coluna: 'VISITA', motivo: 'VISITOU' },
		],
		[
			'negociação cancelada e depois visita desmarcada',
			{
				responsavel: A,
				visita: visita({ estado: 'CANCELADA', criadaEm: dias(1) }),
				negociacao: cancelada(dias(2)),
			},
			{ coluna: 'CORRETOR', motivo: 'REMARCAR_VISITA' },
		],
		[
			'negociação viva, faltam 2 documentos',
			{ negociacao: negociacao(), documentosFaltando: 2 },
			{ coluna: 'CREDITO', motivo: 'FALTAM_DOCUMENTOS', quantidade: 2 },
		],
		[
			'negociação viva, processo EM_ANALISE',
			{ negociacao: negociacao(), processo: processo() },
			{ coluna: 'CREDITO', motivo: 'PROCESSO', etapa: 'EM_ANALISE', quantidade: null },
		],
		...(['INCONFORME', 'CREDITO_NAO_APROVADO'] as const).map(
			(etapa): [string, Partial<FatosDaPessoa>, object] => [
				`processo ${etapa}, faltam 2 documentos`,
				{ negociacao: negociacao(), processo: processo({ etapa }), documentosFaltando: 2 },
				{ coluna: 'CREDITO', motivo: 'PROCESSO', etapa, quantidade: null },
			],
		),
		[
			'processo SIMULACAO, faltam 2 documentos',
			{ negociacao: negociacao(), processo: processo({ etapa: 'SIMULACAO' }), documentosFaltando: 2 },
			{ coluna: 'CREDITO', motivo: 'FALTAM_DOCUMENTOS', quantidade: 2 },
		],
		[
			'negociação viva e visita agendada',
			{ negociacao: negociacao(), visita: visita() },
			{ coluna: 'CREDITO', motivo: 'PROCESSO', etapa: null },
		],
		['follow-up ativo', { negociacao: negociacao(), followUp: followUp() }, null],
		[
			'follow-up ativo e retomado',
			{ negociacao: negociacao(), followUp: followUp({ retomado: true }) },
			{ coluna: 'CREDITO', motivo: 'PROCESSO' },
		],
		[
			'follow-up ativo e visita criada depois dele',
			{ followUp: followUp(), visita: visita() },
			{ coluna: 'VISITA', motivo: 'VISITA_MARCADA' },
		],
		['follow-up encerrado SEM_INTERESSE', { followUp: encerrado('SEM_INTERESSE') }, null],
		[
			'follow-up sem interesse e envio entre a criação e o encerramento',
			{ followUp: encerrado('SEM_INTERESSE'), envio: envio({ enviadoEm: dias(4.5) }) },
			null,
		],
		[
			'follow-up sem interesse e envio depois do encerramento',
			{ followUp: encerrado('SEM_INTERESSE'), envio: envio() },
			{ coluna: 'CORRETOR', motivo: 'ESPERA_ACEITE' },
		],
		[
			'follow-up sem interesse e vínculo depois do encerramento',
			{ followUp: encerrado('SEM_INTERESSE'), vinculadoEm: dias(1) },
			{ coluna: 'TRIAGEM', motivo: 'CHEGOU' },
		],
		[
			'follow-up RETOMOU, processo CREDITO_NAO_APROVADO',
			{
				negociacao: negociacao(),
				processo: processo({ etapa: 'CREDITO_NAO_APROVADO' }),
				followUp: encerrado('RETOMOU'),
			},
			{ coluna: 'CREDITO', motivo: 'RETOMOU', etapa: null },
		],
		[
			'processo CREDITO_NAO_APROVADO sem follow-up',
			{ negociacao: negociacao(), processo: processo({ etapa: 'CREDITO_NAO_APROVADO' }) },
			{ coluna: 'CREDITO', motivo: 'PROCESSO', etapa: 'CREDITO_NAO_APROVADO' },
		],
		[
			'lead SEM_POSSIBILIDADE sem negociação viva',
			{ responsavel: A, lead: lead({ estado: 'SEM_POSSIBILIDADE' }) },
			null,
		],
		['contrato assinado, nada depois', { responsavel: A, contratoEm: dias(1) }, null],
		[
			'contrato assinado e visita agendada criada antes dele',
			{ contratoEm: dias(1), visita: visita() },
			null,
		],
		[
			'contrato assinado e visita agendada criada depois dele',
			{ contratoEm: dias(4), visita: visita() },
			{ coluna: 'VISITA', motivo: 'VISITA_MARCADA' },
		],
		[
			'contrato assinado e negociação cancelada criada depois dele',
			{ contratoEm: dias(4), negociacao: cancelada(dias(1)) },
			null,
		],
		[
			'contrato assinado e envio feito depois dele',
			{ contratoEm: dias(4), envio: envio() },
			{ coluna: 'CORRETOR', motivo: 'ESPERA_ACEITE' },
		],
		[
			'contrato assinado e negociação viva criada depois dele',
			{ contratoEm: dias(4), negociacao: negociacao() },
			{ coluna: 'CREDITO', motivo: 'PROCESSO' },
		],
		[
			'lead atualizado depois do aceite',
			{ responsavel: A, envio: envio({ situacao: 'ACEITO', fim: dias(3) }) },
			{ coluna: 'CORRETOR', motivo: 'FALAR', desde: horas(1) },
		],
		[
			'lead SEM_POSSIBILIDADE com negociação viva',
			{ lead: lead({ estado: 'SEM_POSSIBILIDADE' }), negociacao: negociacao() },
			{ coluna: 'CREDITO', motivo: 'PROCESSO' },
		],
		[
			'recomeço depois do contrato ignora o follow-up anterior a ele',
			{ contratoEm: dias(4), negociacao: negociacao(), followUp: followUp() },
			{ coluna: 'CREDITO', motivo: 'PROCESSO' },
		],
	]

	it.each(casos)('%s', (_nome, mudancas, esperado) => {
		const posicao = classificar(fatos(mudancas), PRAZOS, AGORA)
		if (esperado === null) expect(posicao).toBeNull()
		// Campo a campo: o `toMatchObject` do Bun aceita qualquer `Date`.
		else
			for (const [campo, valor] of Object.entries(esperado))
				expect(posicao?.[campo as keyof Posicao]).toEqual(valor)
	})
})

describe('classificar: a visita nova depois do crédito recusado', () => {
	const recusado = (mudancas: Partial<FatosDaPessoa> = {}) =>
		fatos({
			responsavel: A,
			negociacao: negociacao({ criadaEm: dias(60), movimentoEm: dias(40) }),
			// um evento de ontem no processo não muda a data da recusa
			processo: processo({ etapa: 'CREDITO_NAO_APROVADO', movimentoEm: dias(1), encerradoEm: dias(40) }),
			followUp: followUp({ criadoEm: dias(40) }),
			registroEm: dias(40),
			...mudancas,
		})
	const ler = (mudancas: Partial<FatosDaPessoa>) => {
		const p = classificar(recusado(mudancas), PRAZOS, AGORA)
		return p && [p.coluna, p.motivo, p.parado]
	}
	const nova = (m: Partial<Visita> = {}) => visita({ criadaEm: dias(3), ...m })
	const feita = { estado: 'REALIZADA', inicioEm: dias(2), fimEm: dias(2) } as const

	it('marcada para amanhã: Visita, sem vermelho e com a data dela', () => {
		expect(ler({ visita: nova() })).toEqual(['VISITA', 'VISITA_MARCADA', false])
		expect(classificar(recusado({ visita: nova() }), PRAZOS, AGORA)?.quando).toEqual(horas(-24))
	})

	it('passou sem resultado: falta o resultado', () => {
		expect(ler({ visita: nova({ inicioEm: dias(1), fimEm: dias(1) }) })).toEqual([
			'VISITA',
			'VISITA_SEM_RESULTADO',
			false,
		])
	})

	it('realizada: falta negociar, no prazo de sempre, e a negociação viva não vira cancelada', () => {
		const comRegistro = (registroEm: Date) =>
			ler({ visita: nova(feita), negociacao: negociacao({ movimentoEm: dias(1) }), registroEm })
		expect(comRegistro(dias(7))).toEqual(['VISITA', 'VISITOU', false])
		expect(comRegistro(dias(8))).toEqual(['VISITA', 'VISITOU', true])
	})

	it('vale também com o lead SEM_POSSIBILIDADE e sem follow-up', () => {
		expect(ler({ visita: nova(), lead: lead({ estado: 'SEM_POSSIBILIDADE' }), followUp: null })).toEqual([
			'VISITA',
			'VISITA_MARCADA',
			false,
		])
	})

	it('com a negociação cancelada, o lead SEM_POSSIBILIDADE sai', () => {
		const fechada = { visita: nova(feita), negociacao: cancelada(dias(1)) }
		expect(ler({ ...fechada, lead: lead({ estado: 'SEM_POSSIBILIDADE' }) })).toBeNull()
		expect(ler(fechada)?.slice(0, 2)).toEqual(['CORRETOR', 'NEGOCIACAO_CANCELADA'])
	})

	it('entre a visita nova e o RETOMOU, vale o que veio por último', () => {
		const retomou = (em: Date) => ({
			followUp: followUp({ ativo: false, encerramento: 'RETOMOU', criadoEm: dias(40), encerradoEm: em }),
		})
		for (const estado of ['AGENDADA', 'CANCELADA'] as const)
			expect(ler({ visita: nova({ estado }), ...retomou(dias(2)) })).toEqual(['CREDITO', 'RETOMOU', false])
		expect(ler({ visita: nova(), ...retomou(dias(4)) })).toEqual(['VISITA', 'VISITA_MARCADA', false])
	})

	it('criada antes da recusa, ou sem visita: segue fora', () => {
		expect(ler({ visita: nova({ criadaEm: dias(41) }) })).toBeNull()
		expect(ler({})).toBeNull()
	})

	it.each(['CANCELADA', 'NAO_COMPARECEU'] as const)('%s: remarcar a visita, no prazo de sempre', estado => {
		const comRegistro = (registroEm: Date) => ler({ visita: nova({ estado }), registroEm })
		expect(comRegistro(dias(7))).toEqual(['CORRETOR', 'REMARCAR_VISITA', false])
		expect(comRegistro(dias(8))).toEqual(['CORRETOR', 'REMARCAR_VISITA', true])
		expect(ler({ visita: nova({ estado }), followUp: null })?.slice(0, 2)).toEqual([
			'CORRETOR',
			'REMARCAR_VISITA',
		])
	})

	it('sem follow-up, a visita de antes da recusa não tira de Crédito', () => {
		for (const estado of ['AGENDADA', 'CANCELADA'] as const)
			expect(ler({ visita: nova({ estado, criadaEm: dias(41) }), followUp: null })?.slice(0, 2)).toEqual([
				'CREDITO',
				'PROCESSO',
			])
	})

	it('processo novo: volta a Crédito', () => {
		expect(
			ler({
				visita: nova(),
				processo: processo(),
				followUp: followUp({ criadoEm: dias(40), retomado: true }),
			}),
		).toEqual(['CREDITO', 'PROCESSO', false])
	})
})

describe('classificar: o prazo', () => {
	// `em` é o início da espera; todo o resto dos fatos fica recente.
	const casos: [string, MotivoDoCartao, number, (em: Date) => Partial<FatosDaPessoa>][] = [
		['Triagem desde criadoEm', 'CHEGOU', 1, em => ({ lead: lead({ criadoEm: em }) })],
		[
			'Triagem desde envio.fim',
			'ENVIO_RECUSADO',
			1,
			em => ({ lead: lead({ criadoEm: dias(30) }), envio: envio({ situacao: 'RECUSADO', fim: em }) }),
		],
		['Triagem desde voltouEm', 'CHEGOU', 1, em => ({ lead: lead({ criadoEm: dias(30), voltouEm: em }) })],
		['FALAR desde atualizadoEm', 'FALAR', 2, em => ({ responsavel: A, lead: lead({ atualizadoEm: em }) })],
		[
			'FALAR desde o aceite',
			'FALAR',
			2,
			em => ({
				responsavel: A,
				lead: lead({ atualizadoEm: dias(30) }),
				envio: envio({ situacao: 'ACEITO', fim: em }),
			}),
		],
		[
			'FALAR desde o vínculo do lead da captura',
			'FALAR',
			2,
			em => ({ responsavel: A, lead: lead({ atualizadoEm: dias(30) }), vinculadoEm: em }),
		],
		[
			'FALAR desde atualizadoEm, com vínculo anterior',
			'FALAR',
			2,
			em => ({ responsavel: A, lead: lead({ atualizadoEm: em }), vinculadoEm: dias(30) }),
		],
		[
			'FALAR desde o aceite, com vínculo recente',
			'FALAR',
			2,
			em => ({
				responsavel: A,
				lead: lead({ atualizadoEm: dias(30) }),
				envio: envio({ situacao: 'ACEITO', fim: em }),
				vinculadoEm: horas(1),
			}),
		],
		[
			'COMBINAR_VISITA desde registroEm',
			'COMBINAR_VISITA',
			7,
			em => ({ responsavel: A, lead: lead({ estado: 'CONTATO_REALIZADO' }), registroEm: em }),
		],
		[
			'REMARCAR_VISITA desde registroEm',
			'REMARCAR_VISITA',
			7,
			em => ({ responsavel: A, visita: visita({ estado: 'CANCELADA' }), registroEm: em }),
		],
		[
			'NEGOCIACAO_CANCELADA desde registroEm',
			'NEGOCIACAO_CANCELADA',
			7,
			em => ({ responsavel: A, negociacao: cancelada(dias(1)), registroEm: em }),
		],
		['VISITOU desde registroEm', 'VISITOU', 7, em => ({ visita: realizada(), registroEm: em })],
		[
			'VISITA_SEM_RESULTADO desde fimEm',
			'VISITA_SEM_RESULTADO',
			2,
			em => ({ visita: visita({ inicioEm: em, fimEm: em }) }),
		],
		[
			'PROCESSO desde processo.movimentoEm',
			'PROCESSO',
			10,
			em => ({ negociacao: negociacao(), processo: processo({ movimentoEm: em }) }),
		],
		[
			'PROCESSO sem processo, desde negociacao.movimentoEm',
			'PROCESSO',
			10,
			em => ({ negociacao: negociacao({ movimentoEm: em }) }),
		],
		[
			'PROCESSO CONFORME',
			'PROCESSO',
			10,
			em => ({
				negociacao: negociacao(),
				processo: processo({ etapa: 'CONFORME', movimentoEm: em }),
			}),
		],
		[
			'RETOMOU desde encerradoEm',
			'RETOMOU',
			10,
			em => ({
				negociacao: negociacao(),
				processo: processo({ etapa: 'CREDITO_NAO_APROVADO', movimentoEm: dias(30) }),
				followUp: encerrado('RETOMOU', em),
			}),
		],
	]

	it.each(casos)('%s', (_nome, motivo, prazo, mudancas) => {
		const noPrazo = dias(prazo)
		const emDia = classificar(fatos(mudancas(noPrazo)), PRAZOS, AGORA)
		expect(emDia).toMatchObject({ motivo, parado: false })
		expect(emDia?.desde).toEqual(noPrazo)
		const vencido = antes(prazo * DIA_MS + 1)
		expect(classificar(fatos(mudancas(vencido)), PRAZOS, AGORA)).toMatchObject({
			motivo,
			parado: true,
		})
	})

	it('espera do aceite e visita marcada nunca ficam paradas', () => {
		const velho = dias(400)
		for (const mudancas of [{ envio: envio({ enviadoEm: velho }) }, { visita: visita({ criadaEm: velho }) }])
			expect(classificar(fatos({ ...mudancas, registroEm: velho }), PRAZOS, AGORA)?.parado).toBe(false)
	})

	it('o lead que esperou 3 dias na Triagem não chega vermelho ao corretor', () => {
		const posicao = classificar(
			fatos({
				responsavel: A,
				lead: lead({ criadoEm: dias(3), atualizadoEm: dias(3) }),
				envio: envio({ situacao: 'ACEITO', fim: antes(5 * 60_000) }),
			}),
			PRAZOS,
			AGORA,
		)
		expect(posicao).toMatchObject({ motivo: 'FALAR', parado: false })
	})
})
