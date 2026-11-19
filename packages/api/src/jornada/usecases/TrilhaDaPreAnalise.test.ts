import { describe, expect, it } from 'bun:test'
import { trocaNaTrilha } from '@pre-analise/objects'
import { DADOS_POR_ACAO } from '@shared/auditoria'

/**
 * A trilha da pré-análise (task 106.5, E-12, C-E16) nos `dados` das ações que a reavaliam, com a régua que a gravação
 * usa (`DADOS_POR_ACAO[acao].strict()`, `shared/auditoria/gravar.ts`): a chave não declarada faz a ação inteira falhar
 * dentro da transação.
 */
const TROCA = { correspondenteAntes: null, correspondenteDepois: '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71' }

const BASE = {
	enviar_para_analise: { repetida: false },
	conferir_documento_da_pre_aprovacao: { tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO', desfecho: null },
	devolver_documento_da_pre_aprovacao: {
		tipo: 'RG_CPF',
		situacao: 'DEVOLVIDO',
		motivo: 'Ilegível',
		desfecho: null,
	},
	aprovar_documento: { tipo: 'RG_CPF', situacao: 'APROVADO', desfecho: null },
	devolver_documento: { tipo: 'RG_CPF', situacao: 'DEVOLVIDO', motivo: 'Ilegível', desfecho: 'PENDENTE' },
	recusar_pre_aprovacao: { motivo: 'Renda incompatível' },
	liberar_pre_aprovacao_recusada: { motivo: 'Conversou com a corretora' },
	registrar_identidade: {
		resultado: 'CONFIRMADO',
		scores: { similaridade: 0.6, antispoof: 0.8, liveness: 0.99 },
		consentimentoVersao: '2026-12',
		documentoId: null,
	},
	confirmar_documento_do_onboarding: { tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO', retomada: false },
	abrir_processo_caixa: { etapa: 'DOCUMENTOS_RECEBIDOS' },
	sinalizar_documentacao_anexada: {
		processoId: '0b7c2a51-9d3e-4f68-8a21-6c5e4d3b2a19',
		correspondenteId: '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71',
		atribuido: true,
	},
} as const

const gravaria = (acao: keyof typeof BASE, dados: unknown) =>
	DADOS_POR_ACAO[acao].strict().safeParse(dados).success

describe('a troca da pré-análise nos dados da auditoria (task 106.5)', () => {
	for (const acao of Object.keys(BASE) as (keyof typeof BASE)[]) {
		it(`${acao} aceita a troca e a órfã nova; ficouOrfa falso e chave fora da troca recusam os dados`, () => {
			expect(gravaria(acao, { ...BASE[acao], preAnalise: TROCA })).toBe(true)
			const orfa = { correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: true as const }
			expect(DADOS_POR_ACAO[acao].strict().parse({ ...BASE[acao], preAnalise: orfa })).toEqual({
				...BASE[acao],
				preAnalise: orfa,
			})
			// o `false` não se grava (o helper omite): um `false` perdido falha alto, em vez de sumir no parse
			expect(gravaria(acao, { ...BASE[acao], preAnalise: { ...TROCA, ficouOrfa: false } })).toBe(false)
			expect(gravaria(acao, { ...BASE[acao], preAnalise: TROCA, ficouOrfa: true })).toBe(false)
		})
	}

	it('só a repetição do envio, a identidade, o confirmar sem pré-análise, a abertura de antes e a decisão de documento de negociação gravam sem a troca', () => {
		const semTroca = (Object.keys(BASE) as (keyof typeof BASE)[]).filter(acao => gravaria(acao, BASE[acao]))
		expect(semTroca.sort()).toEqual([
			'abrir_processo_caixa',
			'aprovar_documento',
			'confirmar_documento_do_onboarding',
			'devolver_documento',
			'enviar_para_analise',
			'registrar_identidade',
		])
	})

	it('trocaNaTrilha grava ficouOrfa só quando verdadeiro', () => {
		expect(trocaNaTrilha({ ...TROCA, ficouOrfa: false })).toEqual(TROCA)
		expect(trocaNaTrilha({ correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: true })).toEqual(
			{
				correspondenteAntes: null,
				correspondenteDepois: null,
				ficouOrfa: true,
			},
		)
	})

	it('a saída do correspondente grava as pré-análises que ficaram órfãs, pelos clientes, só quando houve', () => {
		const CLIENTES = ['3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731']
		expect(
			DADOS_POR_ACAO.desativar_usuario.strict().safeParse({ ativo: false, preAnalisesOrfas: CLIENTES })
				.success,
		).toBe(true)
		expect(
			DADOS_POR_ACAO.editar_permissoes
				.strict()
				.safeParse({ de: 'CORRESPONDENTE', para: 'CORRETOR', preAnalisesOrfas: CLIENTES }).success,
		).toBe(true)
		expect(DADOS_POR_ACAO.desativar_usuario.strict().safeParse({ ativo: false }).success).toBe(true)
	})
})
