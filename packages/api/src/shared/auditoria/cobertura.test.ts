import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import * as anotacao from '@anotacao/usecases'
import * as atendimento from '@atendimento/usecases'
import * as cliente from '@cliente/usecases'
import * as conducao from '@conducao/usecases'
import * as credito from '@credito/usecases'
import * as dispositivo from '@dispositivo/usecases'
import * as documento from '@documento/usecases'
import * as equipe from '@equipe/usecases'
import * as estoque from '@estoque/usecases'
import * as financeiro from '@financeiro/usecases'
import * as financiamento from '@financiamento/usecases'
import * as followup from '@followup/usecases'
import * as identidade from '@identidade/usecases'
import * as identificacao from '@identificacao/usecases'
import * as interesse from '@interesse/usecases'
import * as jornada from '@jornada/usecases'
import * as lead from '@lead/usecases'
import * as meta from '@meta/usecases'
import * as negociacao from '@negociacao/usecases'
import * as notificacao from '@notificacao/usecases'
import * as preAnalise from '@pre-analise/usecases'
import * as regra from '@regra/usecases'
import * as rotina from '@rotina/usecases'
import { Handler } from '@shared/types/Handler'
import * as solicitacao from '@solicitacao/usecases'
import * as titular from '@titular/usecases'
import * as visita from '@visita/usecases'
import type { z } from 'zod'
import { DADOS_POR_ACAO } from './acoes'

const MODULOS = [
	anotacao,
	atendimento,
	cliente,
	conducao,
	credito,
	dispositivo,
	documento,
	equipe,
	estoque,
	financeiro,
	financiamento,
	followup,
	identidade,
	identificacao,
	interesse,
	jornada,
	lead,
	meta,
	negociacao,
	notificacao,
	preAnalise,
	regra,
	rotina,
	solicitacao,
	titular,
	visita,
]

/**
 * Todo usecase de todos os módulos, instanciado sem dependências: só se leem `name` e
 * `auditoria`, que são inicializadores de campo e não tocam em nada injetado.
 */
function usecases(): { name: string; auditoria: string }[] {
	const vistos = new Map<string, { name: string; auditoria: string }>()
	for (const modulo of MODULOS) {
		for (const exportado of Object.values(modulo)) {
			if (typeof exportado !== 'function' || !(exportado.prototype instanceof Handler)) continue
			const instancia = Reflect.construct(exportado, []) as Handler<z.ZodType, z.ZodType>
			vistos.set(instancia.name, { name: instancia.name, auditoria: instancia.auditoria })
		}
	}
	return [...vistos.values()]
}

/** Nomes de campo que não podem ir para a auditoria, em qualquer grafia. */
const SENSIVEIS = /senha|token|cpf/i

describe('auditoria · cobertura do catálogo', () => {
	const todos = usecases()
	const registram = todos.filter(u => u.auditoria === 'registra').map(u => u.name)

	it('enxerga os usecases dos quinze módulos', () => {
		// Se um módulo sumir da lista de cima, o teste passa sem olhar nada — este número acusa.
		expect(todos.length).toBeGreaterThanOrEqual(60)
	})

	it('toda ação que registra tem o formato de dados no mapa', () => {
		const semFormato = registram.filter(acao => !Object.hasOwn(DADOS_POR_ACAO, acao))
		expect(semFormato).toEqual([])
	})

	it('o mapa não tem ação que nenhum usecase registra', () => {
		const orfas = Object.keys(DADOS_POR_ACAO).filter(acao => !registram.includes(acao))
		expect(orfas).toEqual([])
	})

	it('nenhum formato leva senha, token ou CPF', () => {
		const vazamentos = Object.entries(DADOS_POR_ACAO).flatMap(([acao, formato]) =>
			Object.keys((formato as z.ZodObject).shape)
				.filter(campo => SENSIVEIS.test(campo))
				.map(campo => `${acao}.${campo}`),
		)
		expect(vazamentos).toEqual([])
	})

	it('toda ação segue o padrão snake_case do `name`', () => {
		expect(todos.map(u => u.name).filter(nome => !/^[a-z]+(_[a-z]+)*$/.test(nome))).toEqual([])
	})
})
