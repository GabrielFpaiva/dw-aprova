import { describe, expect, it } from 'bun:test'
import { MotivoDaBarra } from '@atendimento/enums'
import { chamadaDa, FERRAMENTAS_DA_DUDA } from './ferramentasDaDuda'

describe('ferramentas da Duda', () => {
	it('são as sete da spec, estritas e sem campo extra', () => {
		expect(FERRAMENTAS_DA_DUDA.map(f => f.name)).toEqual([
			'listar_imoveis',
			'ver_imovel',
			'salvar_qualificacao',
			'entregar_lead',
			'barrar',
			'chamar_pessoa',
			'sem_interesse',
		])
		for (const ferramenta of FERRAMENTAS_DA_DUDA) {
			expect(ferramenta.strict).toBe(true)
			expect(ferramenta.input_schema.additionalProperties).toBe(false)
			expect(ferramenta.input_schema.required ?? []).toEqual(
				Object.keys(ferramenta.input_schema.properties ?? {}),
			)
			// só o que o modo estrito garante: nada de tipo em lista nem limite de número ou de texto
			expect(JSON.stringify(ferramenta.input_schema)).not.toMatch(
				/"type":\[|minimum|maximum|minLength|maxLength/,
			)
		}
	})

	it('salvar_qualificacao converte a renda em reais para centavos e deixa de fora o que veio nulo', () => {
		const chamada = chamadaDa('salvar_qualificacao', {
			renda_reais: 2800.5,
			carteira_assinada: true,
			fgts: null,
			restricao_no_nome: false,
			nome: 'Carla',
			telefone: null,
			interesse: '2 quartos em Mangabeira',
		})
		expect(chamada).toEqual({
			nome: 'salvar_qualificacao',
			qualificacao: {
				rendaCentavos: 280_050,
				carteiraAssinada: true,
				restricaoNoNome: false,
				nome: 'Carla',
				interesse: '2 quartos em Mangabeira',
			},
		})
	})

	it('barrar só aceita os motivos do D-14', () => {
		expect(chamadaDa('barrar', { motivo: MotivoDaBarra.SO_OLHANDO })).toEqual({
			nome: 'barrar',
			motivo: MotivoDaBarra.SO_OLHANDO,
		})
		expect(chamadaDa('barrar', { motivo: 'RENDA_ALTA' })).toBeNull()
	})

	it('nome desconhecido ou entrada fora do formato é nulo', () => {
		expect(chamadaDa('apagar_tudo', {})).toBeNull()
		expect(chamadaDa('ver_imovel', {})).toBeNull()
		expect(chamadaDa('ver_imovel', { id: 'x', outro: 1 })).toBeNull()
		expect(chamadaDa('salvar_qualificacao', { renda_reais: -1 })).toBeNull()
	})

	it('as sem parâmetro aceitam objeto vazio', () => {
		for (const nome of ['listar_imoveis', 'entregar_lead', 'sem_interesse'] as const) {
			expect(chamadaDa(nome, {})).toEqual({ nome })
		}
		expect(chamadaDa('chamar_pessoa', { motivo: 'pediu uma pessoa' })).toEqual({
			nome: 'chamar_pessoa',
			motivo: 'pediu uma pessoa',
		})
	})
})
