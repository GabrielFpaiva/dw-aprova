import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ErroDaApi } from './api'
import {
	caminhoDaDelegacao,
	caminhoDaTriagem,
	linhaVelha,
	mensagemDoErroDaTriagem,
	rotuloDaTriagem,
	TRIAGENS,
	triagemCompleta,
	triagemEncerrada,
} from './triagem'

describe('hub · triagem do lead (task 62)', () => {
	/** A lista é a do `TriagemDoLead` da API: valor novo lá sem rótulo aqui é o que o review pega. */
	it('toda triagem da API tem rótulo, e na mesma ordem', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'lead', 'enums', 'TriagemDoLead.ts'),
			'utf-8',
		)
		const daApi = [...fonte.matchAll(/^\t([A-Z_]+) = /gm)].map(m => m[1])
		expect(TRIAGENS.map(t => t.valor as string)).toEqual(daApi as string[])
	})

	/** Alterações de 06/10: o "Triar" some depois dela; "limpável" e "outro" ficam abertas. */
	it('encerram a triagem o nome limpo, o sujo e a carta com outro correspondente', () => {
		expect(TRIAGENS.filter(t => triagemEncerrada(t.valor)).map(t => t.valor as string)).toEqual([
			'NOME_LIMPO',
			'NOME_SUJO',
			'CARTA_COM_OUTRO_CORRESPONDENTE',
		])
		expect(triagemEncerrada('NOME_EM_ANALISE')).toBe(false)
	})

	/** Reunião de 08/10 (task 94): os nomes mudam na tela; os valores do enum na API ficam. */
	it('os nomes da triagem: Nada consta, Com restrição e Pendente', () => {
		expect(rotuloDaTriagem('NOME_LIMPO')).toBe('Nada consta')
		expect(rotuloDaTriagem('NOME_SUJO')).toBe('Com restrição')
		expect(rotuloDaTriagem('NOME_LIMPAVEL')).toBe('Pendente')
		expect(TRIAGENS.map(t => t.rotulo).join(' ')).not.toMatch(/nome (limp|sujo)/i)
	})

	it('o rótulo da triagem; valor desconhecido (API mais nova que o site) sai legível, sem quebrar', () => {
		expect(rotuloDaTriagem('NOME_LIMPAVEL')).toBe('Pendente')
		expect(rotuloDaTriagem('CARTA_COM_OUTRO_CORRESPONDENTE')).toBe('Carta com outro correspondente')
		expect(rotuloDaTriagem('NOME_EM_ANALISE')).toBe('nome em analise')
		expect(rotuloDaTriagem(null)).toBeNull()
	})

	it('OUTRO só completa com a descrição; as outras, sem ela', () => {
		expect(triagemCompleta({ triagem: '', descricao: '' })).toBe(false)
		expect(triagemCompleta({ triagem: 'NOME_SUJO', descricao: '' })).toBe(true)
		expect(triagemCompleta({ triagem: 'OUTRO', descricao: '   ' })).toBe(false)
		expect(triagemCompleta({ triagem: 'OUTRO', descricao: 'mora fora' })).toBe(true)
		expect(triagemCompleta({ triagem: 'NOME_SUJO', descricao: 'x'.repeat(501) })).toBe(false)
		// o limite é do texto aparado, que é o que vai à API (review da #187)
		expect(triagemCompleta({ triagem: 'OUTRO', descricao: `  ${'x'.repeat(500)}\n ` })).toBe(true)
	})

	/** A A02 e a C01 velhas (review da #187): a tela relê a lista e fecha o diálogo. */
	it('o lead que saiu da fila é linha velha, como o não encontrado e a triagem não delegada', () => {
		expect(linhaVelha(new ErroDaApi(409, 'LEAD_FORA_DA_FILA'))).toBe(true)
		expect(linhaVelha(new ErroDaApi(404, 'LEAD_NAO_ENCONTRADO'))).toBe(true)
		expect(linhaVelha(new ErroDaApi(422, 'CORRESPONDENTE_INVALIDO'))).toBe(false)
	})

	it('os caminhos das rotas do lead', () => {
		expect(caminhoDaTriagem('abc')).toBe('/leads/abc/triagem')
		expect(caminhoDaDelegacao('abc')).toBe('/leads/abc/triagem/delegacao')
	})

	it('as recusas da API viram frase; a da tela velha diz que a lista foi relida', () => {
		expect(mensagemDoErroDaTriagem(new ErroDaApi(422, 'DESCRICAO_OBRIGATORIA'))).toBe(
			'Descreva a triagem quando escolher "Outro".',
		)
		expect(mensagemDoErroDaTriagem(new ErroDaApi(422, 'CORRESPONDENTE_INVALIDO'))).toBe(
			'Este correspondente não está mais ativo. Escolha outro.',
		)
		expect(mensagemDoErroDaTriagem(new ErroDaApi(409, 'TRIAGEM_NAO_DELEGADA'))).toBe(
			'A triagem já não estava delegada. A lista foi atualizada.',
		)
		expect(mensagemDoErroDaTriagem(new ErroDaApi(404, 'LEAD_NAO_ENCONTRADO'))).toBe(
			'Este lead não está mais disponível para triar. A lista foi atualizada.',
		)
		expect(mensagemDoErroDaTriagem(new ErroDaApi(409, 'LEAD_FORA_DA_FILA'))).toBe(
			'Este lead saiu da fila (encerrado ou em negociação). A lista foi atualizada.',
		)
		expect(mensagemDoErroDaTriagem(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
	})
})
