import { describe, expect, it, mock } from 'bun:test'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const { mensagemDoErroDoPedido } = await import(
	'@/components/hub/gerente/conectadas/PedidoDoTitularConectada'
)

import { mensagemDoAnexo } from './anexo'
import { mensagemDoErroDaAnotacao } from './anotacao'
import { ErroDaApi } from './api'
import { mensagemDoEnvioDaImagem } from './cadastroDoEstoque'
import { mensagemDaDecisao, mensagemDoDownload } from './decisaoDoDocumento'
import { mensagemDoCancelamento, mensagemDoPersonalizado } from './documentoPersonalizado'
import { mensagemDoErroDoProcesso } from './envioAoBanco'
import { mensagemDaLiberacao } from './errosDoLead'
import { mensagemDoInteressePeloEstoque } from './estoqueDoCorretor'
import { mensagemDaFalhaAoSalvarRegras } from './falhaAoSalvarRegras'
import { textoGeralDaAcao } from './falhas'
import { mensagemDaVisita, mensagemDoAtendimento } from './filaDeInteresses'
import { mensagemDoErroDoFinanceiro } from './financeiro'
import { mensagemDoErroDoFollowUp } from './followUp'
import {
	mensagemDoErroDaEquipe,
	mensagemDoErroDaLiberacao,
	mensagemDoErroDoBloqueio,
	mensagemDoErroDoConvite,
} from './gerente'
import { mensagemDeAbrirNegociacao } from './negociacaoDoCliente'
import { mensagemDaNovaNegociacao } from './novaNegociacao'
import { mensagemDoPedidoDeAcesso } from './pedidoDeAcesso'
import { mensagemDeAtribuirPreAnalise } from './preAnaliseOrfa'
import { mensagemDoErroDoRetorno } from './retornoDoProcesso'
import { mensagemDoErroAoSalvar, mensagemDoErroDoPdf } from './simulacao'
import { mensagemDoErroDaTriagem } from './triagem'

/**
 * Task 48: o texto do erro de uma ação passa pelo `mensagemDaAcao` (401, 403 e a falha depois do commit)
 * antes do mapa da tela. As ações com `try/catch` próprio chamavam o mapa direto, e nenhum destes conhecia
 * o 403: o Gerente sem permissão lia "Não foi possível concluir. Tente de novo.", e tentava de novo.
 */
const MAPAS: [string, (erro: unknown) => string][] = [
	['anexo (B09)', mensagemDoAnexo],
	['anotação', mensagemDoErroDaAnotacao],
	['imagem do estoque', erro => mensagemDoEnvioDaImagem('capa.jpg', erro)],
	['documento personalizado', mensagemDoPersonalizado],
	['cancelar documento personalizado', erro => mensagemDoCancelamento(erro)],
	['envio ao banco (C02)', erro => mensagemDoErroDoProcesso(erro, 'Tente de novo.')],
	['interesse pelo estoque (B10)', mensagemDoInteressePeloEstoque],
	['regras (G05)', mensagemDaFalhaAoSalvarRegras],
	['atendimento do interesse', mensagemDoAtendimento],
	['visita do interesse', mensagemDaVisita],
	['financeiro', mensagemDoErroDoFinanceiro],
	['follow-up', mensagemDoErroDoFollowUp],
	['equipe (A11)', erro => mensagemDoErroDaEquipe(erro)],
	['liberação (Gerente)', mensagemDoErroDaLiberacao],
	['liberação (B03)', mensagemDaLiberacao],
	['bloqueio', mensagemDoErroDoBloqueio],
	['convite', mensagemDoErroDoConvite],
	['decisão do documento (C03)', mensagemDaDecisao],
	['abrir negociação pelo cliente', mensagemDeAbrirNegociacao],
	['nova negociação (B07)', erro => mensagemDaNovaNegociacao(erro, 'Ana')],
	['pedido de acesso', mensagemDoPedidoDeAcesso],
	['retorno do processo (C05)', mensagemDoErroDoRetorno],
	['salvar a simulação (C04)', mensagemDoErroAoSalvar],
	['ler o PDF da simulação (C04)', mensagemDoErroDoPdf],
	['triagem', mensagemDoErroDaTriagem],
	['pedido do titular (A16)', mensagemDoErroDoPedido],
	['atribuir a pré-análise órfã (B16)', erro => mensagemDeAtribuirPreAnalise(erro)],
]

describe('hub · o texto geral de uma ação', () => {
	/** O 403 com código de domínio diz mais que "sem permissão": quem explica é o mapa da tela. */
	it('o 403 de papel é "sem permissão"; o 403 com código de domínio fica com o mapa', () => {
		expect(textoGeralDaAcao(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe(
			'Você não tem permissão para fazer isso.',
		)
		expect(textoGeralDaAcao(new ErroDaApi(403, null))).toBe('Você não tem permissão para fazer isso.')
		expect(textoGeralDaAcao(new ErroDaApi(403, 'PEDIDO_DE_OUTRA_PESSOA'))).toBeNull()
		expect(mensagemDoCancelamento(new ErroDaApi(403, 'PEDIDO_DE_OUTRA_PESSOA'))).toContain('quem pediu')
	})

	it('a C03 diz o que fazer em cada recusa da decisão', () => {
		expect(mensagemDaDecisao(new ErroDaApi(409, 'TRANSICAO_DE_DOCUMENTO_INVALIDA'))).toContain('Recarregue')
		expect(mensagemDaDecisao(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(
			'Não foi possível registrar a decisão. Tente de novo.',
		)
		expect(mensagemDoDownload(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe(
			'Você não tem permissão para fazer isso.',
		)
	})

	/** A15 e A27: o arquivo sumiu do storage e a finalidade "Outro" sem descrição. */
	it('o arquivo que sumiu e a finalidade sem descrição têm texto próprio', () => {
		expect(mensagemDoDownload(new ErroDaApi(409, 'ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO'))).toBe(
			'O arquivo deste documento não está mais no armazenamento. Peça ao corretor para anexar de novo.',
		)
		expect(mensagemDoDownload(new ErroDaApi(400, 'FINALIDADE_EXIGE_DESCRICAO'))).toBe(
			'Descreva o motivo do download: a opção Outro motivo pede a descrição.',
		)
	})

	/**
	 * Review da 48: o processo passou a outro correspondente com a C03 aberta, e a API responde 404
	 * (`carregarNoAlcance`). "Tente de novo" repetia o 404; recarregar leva à tela de não encontrado.
	 */
	it('a C03 com o documento fora do alcance manda recarregar, não tentar de novo', () => {
		const foraDoAlcance = new ErroDaApi(404, 'DOCUMENTO_NAO_ENCONTRADO')
		expect(mensagemDaDecisao(foraDoAlcance)).toBe(
			'Este documento não está mais com você. Recarregue a página.',
		)
		expect(mensagemDoDownload(foraDoAlcance)).toBe(
			'Este documento não está mais com você. Recarregue a página.',
		)
	})
})

describe('hub · todo mapa de erro de ação passa pelo mensagemDaAcao', () => {
	for (const [nome, mapa] of MAPAS) {
		it(`${nome}: 403 diz que falta permissão`, () => {
			expect(mapa(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe('Você não tem permissão para fazer isso.')
		})

		it(`${nome}: 401 diz que a sessão expirou`, () => {
			expect(mapa(new ErroDaApi(401, 'NAO_AUTENTICADO'))).toBe('A sua sessão expirou. Entre de novo.')
		})

		it(`${nome}: a falha depois do commit não manda tentar de novo`, () => {
			expect(mapa(new ErroDaApi(500, 'SAIDA_INVALIDA'))).toContain('pode já ter sido concluído')
		})
	}
})
