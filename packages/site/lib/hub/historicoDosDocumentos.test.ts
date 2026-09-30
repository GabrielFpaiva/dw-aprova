import { describe, expect, it } from 'bun:test'
import { type EventoDoHistoricoLido, montarHistoricoDosDocumentos } from './historicoDosDocumentos'

const NOME: Record<string, string> = {
	RG_CPF: 'RG e CPF',
	COMPROVANTE_RENDA: 'Comprovante de renda',
	FGTS: 'FGTS',
	CONTRACHEQUE: 'Contracheque',
}
const nomeDoTipo = (tipo: string) => NOME[tipo] ?? tipo

let proximo = 0
/** 10h em Fortaleza do dia de agosto dado, mais `proximo` minutos: a ordem de criação. */
function evento(
	dados: Partial<EventoDoHistoricoLido> & Pick<EventoDoHistoricoLido, 'evento'>,
): EventoDoHistoricoLido {
	proximo += 1
	return {
		id: `e${proximo}`,
		documentoId: 'd1',
		vaga: dados.vaga ?? dados.documentoId ?? 'd1',
		tipo: 'RG_CPF',
		tentativa: 1,
		em: new Date(`2026-08-14T13:${String(proximo).padStart(2, '0')}:00Z`),
		autor: { nome: 'Fernanda Melo', papel: 'CORRETOR' },
		autorTipo: 'USUARIO',
		doLeitor: true,
		motivo: null,
		finalidade: null,
		...dados,
	}
}
const rodrigo = { autor: { nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' }, doLeitor: false }

describe('montarHistoricoDosDocumentos — a linha do tempo da B09', () => {
	it('conta o ciclo de um documento: anexado, correção com motivo, reanexado, aprovado', () => {
		const [rg] = montarHistoricoDosDocumentos(
			[
				evento({ evento: 'ANEXADO' }),
				evento({ evento: 'CORRECAO_SOLICITADA', motivo: 'Foto do RG ilegível', ...rodrigo }),
				evento({ evento: 'ANEXADO', documentoId: 'd2', vaga: 'd1', tentativa: 2 }),
				evento({ evento: 'APROVADO', documentoId: 'd2', vaga: 'd1', tentativa: 2, ...rodrigo }),
			],
			nomeDoTipo,
		)

		expect(rg?.nome).toBe('RG e CPF')
		expect(rg?.itens.map(i => [i.rotulo, i.tom, i.texto ?? null])).toEqual([
			['Anexado por você', 'feito', null],
			['Correção solicitada por Rodrigo Caldas', 'falha', 'Foto do RG ilegível'],
			['Reanexado por você', 'feito', null],
			['Aprovado por Rodrigo Caldas', 'feito', null],
		])
	})

	it('o anexo que ainda espera a revisão fica em andamento', () => {
		const [rg] = montarHistoricoDosDocumentos([evento({ evento: 'ANEXADO' })], nomeDoTipo)

		expect(rg?.itens[0]).toMatchObject({ rotulo: 'Anexado por você', tom: 'atual', texto: 'Em revisão' })
	})

	it('quando: dia e hora de Fortaleza', () => {
		const [rg] = montarHistoricoDosDocumentos(
			[evento({ evento: 'APROVADO', em: new Date('2026-08-14T13:05:00Z'), ...rodrigo })],
			nomeDoTipo,
		)

		expect(rg?.itens[0]?.quando).toBe('14/08 · 10:05')
	})

	it('o cliente pelo app e o sistema não têm nome', () => {
		const [renda] = montarHistoricoDosDocumentos(
			[
				evento({
					evento: 'ENVIADO_NO_APP',
					tipo: 'COMPROVANTE_RENDA',
					autor: null,
					autorTipo: 'CLIENTE',
					doLeitor: false,
				}),
				evento({
					evento: 'CORRECAO_SOLICITADA',
					tipo: 'COMPROVANTE_RENDA',
					motivo: 'Mês errado',
					...rodrigo,
				}),
				evento({
					evento: 'ABANDONADO',
					tipo: 'COMPROVANTE_RENDA',
					autor: null,
					autorTipo: 'SISTEMA',
					doLeitor: false,
				}),
			],
			nomeDoTipo,
		)

		expect(renda?.itens.map(i => [i.rotulo, i.texto ?? null])).toEqual([
			['Enviado pelo cliente no app', null],
			['Correção solicitada por Rodrigo Caldas', 'Mês errado'],
			['Envio não concluído', 'O arquivo não chegou; o sistema liberou a vaga'],
		])
	})

	it('depois de um envio não concluído, o anexo seguinte é um reanexo', () => {
		const [fgts] = montarHistoricoDosDocumentos(
			[
				evento({ evento: 'ABANDONADO', tipo: 'FGTS' }),
				evento({ evento: 'ANEXADO', tipo: 'FGTS', documentoId: 'd2', vaga: 'd1' }),
			],
			nomeDoTipo,
		)

		expect(fgts?.itens.map(i => i.rotulo)).toEqual(['Envio não concluído', 'Reanexado por você'])
		expect(fgts?.itens[0]?.texto).toBe('Outro arquivo foi anexado no lugar')
	})

	it('abrir e baixar, com a finalidade do download', () => {
		const [rg] = montarHistoricoDosDocumentos(
			[
				evento({ evento: 'APROVADO', ...rodrigo }),
				evento({ evento: 'ABERTO' }),
				evento({ evento: 'BAIXADO', finalidade: 'ENVIAR_CAIXA' }),
			],
			nomeDoTipo,
		)

		expect(rg?.itens.slice(1).map(i => [i.rotulo, i.tom, i.texto ?? null])).toEqual([
			['Aberto por você', 'comentario', null],
			['Baixado por você', 'comentario', 'Para enviar ao banco'],
		])
	})

	it('na visão do Gerente, o nome do corretor no lugar de "você"', () => {
		const [rg] = montarHistoricoDosDocumentos([evento({ evento: 'ANEXADO', doLeitor: false })], nomeDoTipo)

		expect(rg?.itens[0]?.rotulo).toBe('Anexado por Fernanda Melo')
	})

	it('quem saiu sem nome aparece pelo papel', () => {
		const [rg] = montarHistoricoDosDocumentos(
			[evento({ evento: 'APROVADO', autor: { nome: null, papel: 'CORRESPONDENTE' }, doLeitor: false })],
			nomeDoTipo,
		)

		expect(rg?.itens[0]?.rotulo).toBe('Aprovado pelo correspondente')
	})

	it('um grupo por tipo, o que mexeu por último primeiro', () => {
		const grupos = montarHistoricoDosDocumentos(
			[
				evento({ evento: 'ANEXADO', tipo: 'RG_CPF' }),
				evento({ evento: 'ANEXADO', tipo: 'FGTS', documentoId: 'd9' }),
				evento({ evento: 'APROVADO', tipo: 'RG_CPF', ...rodrigo }),
			],
			nomeDoTipo,
		)

		expect(grupos.map(g => [g.nome, g.itens.length])).toEqual([
			['RG e CPF', 2],
			['FGTS', 1],
		])
	})

	it('a data vem como texto da API e é lida', () => {
		const [rg] = montarHistoricoDosDocumentos(
			[evento({ evento: 'APROVADO', em: '2026-08-14T13:05:00.000Z' as unknown as Date, ...rodrigo })],
			nomeDoTipo,
		)

		expect(rg?.itens[0]?.quando).toBe('14/08 · 10:05')
	})

	it('dois contracheques, duas linhas do tempo: cada um diz se foi aprovado ou devolvido (review da #150)', () => {
		const grupos = montarHistoricoDosDocumentos(
			[
				evento({ evento: 'ANEXADO', tipo: 'CONTRACHEQUE', documentoId: 'c1' }),
				evento({ evento: 'ANEXADO', tipo: 'CONTRACHEQUE', documentoId: 'c2' }),
				evento({ evento: 'CORRECAO_SOLICITADA', tipo: 'CONTRACHEQUE', documentoId: 'c1', ...rodrigo }),
				evento({ evento: 'ANEXADO', tipo: 'CONTRACHEQUE', documentoId: 'c3', vaga: 'c1', tentativa: 3 }),
				evento({ evento: 'APROVADO', tipo: 'CONTRACHEQUE', documentoId: 'c2', ...rodrigo }),
			],
			nomeDoTipo,
		)

		expect(grupos.map(g => [g.nome, g.itens.map(i => i.rotulo)])).toEqual([
			['Contracheque 2', ['Anexado por você', 'Aprovado por Rodrigo Caldas']],
			[
				'Contracheque 1',
				['Anexado por você', 'Correção solicitada por Rodrigo Caldas', 'Reanexado por você'],
			],
		])
		expect(new Set(grupos.map(g => g.chave)).size).toBe(2)
	})

	it('a correção de um contracheque não faz do anexo do outro um reanexo', () => {
		const grupos = montarHistoricoDosDocumentos(
			[
				evento({ evento: 'ANEXADO', tipo: 'CONTRACHEQUE', documentoId: 'c1' }),
				evento({ evento: 'CORRECAO_SOLICITADA', tipo: 'CONTRACHEQUE', documentoId: 'c1', ...rodrigo }),
				evento({ evento: 'ANEXADO', tipo: 'CONTRACHEQUE', documentoId: 'c2' }),
			],
			nomeDoTipo,
		)

		const segundo = grupos.find(g => g.itens.some(i => i.id.endsWith(String(proximo))))
		expect(segundo?.itens.map(i => i.rotulo)).toEqual(['Anexado por você'])
	})

	it('sem eventos, nenhum grupo', () => expect(montarHistoricoDosDocumentos([], nomeDoTipo)).toEqual([]))
})
