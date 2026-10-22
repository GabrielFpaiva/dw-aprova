import { describe, expect, it } from 'bun:test'
import { DADOS_POR_ACAO } from '@shared/auditoria'

/**
 * A trilha da pré-análise (task 106.5, E-12, C-E16) nos `dados` das ações da jornada e da identidade que a reavaliam,
 * com a régua que a gravação usa (`DADOS_POR_ACAO[acao].strict()`, `shared/auditoria/gravar.ts`): a chave não
 * declarada faz a ação inteira falhar dentro da transação.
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
	recusar_pre_aprovacao: { motivo: 'Renda incompatível' },
	liberar_pre_aprovacao_recusada: { motivo: 'Conversou com a corretora' },
	aplicar_decisao_da_identidade: { resultado: 'CONFIRMADO', repetida: false, documentoId: null },
} as const

const gravaria = (acao: keyof typeof BASE, dados: unknown) =>
	DADOS_POR_ACAO[acao].strict().safeParse(dados).success

describe('a troca da pré-análise nos dados da auditoria (task 106.5)', () => {
	for (const acao of Object.keys(BASE) as (keyof typeof BASE)[]) {
		it(`${acao} aceita a troca; o ficouOrfa dentro dela não é gravado, e fora dela recusa os dados`, () => {
			expect(gravaria(acao, { ...BASE[acao], preAnalise: TROCA })).toBe(true)
			expect(
				DADOS_POR_ACAO[acao].strict().parse({ ...BASE[acao], preAnalise: { ...TROCA, ficouOrfa: false } }),
			).toEqual({ ...BASE[acao], preAnalise: TROCA })
			expect(gravaria(acao, { ...BASE[acao], preAnalise: TROCA, ficouOrfa: false })).toBe(false)
		})
	}

	it('só a repetição do envio e a identidade que não reavaliou gravam sem a troca', () => {
		const semTroca = (Object.keys(BASE) as (keyof typeof BASE)[]).filter(acao => gravaria(acao, BASE[acao]))
		expect(semTroca.sort()).toEqual(['aplicar_decisao_da_identidade', 'enviar_para_analise'])
	})
})
