import { describe, expect, it } from 'bun:test'
import { CODIGOS_CONHECIDOS, ErroDaApi, ErroDeRede, mensagemDoErro } from './erros'

/**
 * O literal, não a constante: código novo nas rotas que o app chama entra aqui e no mapa. Fonte: o `erros` de cada
 * rota (`identificacao`, `jornada`, `estoque`, `interesse`, `identidade`), os do `Router` (`SAIDA_INVALIDA`,
 * `AUDITORIA_NAO_REGISTRADA`, `ENTRADA_INVALIDA`), o do limite por IP e o da porta fechada.
 */
const DAS_ROTAS_DO_APP = [
	'TERMOS_DESATUALIZADOS',
	'CODIGO_INVALIDO',
	'DESAFIO_EXPIRADO',
	'DESAFIO_INVALIDO',
	'IDENTIFICACAO_EM_EXCESSO',
	'ENVIO_INDISPONIVEL',
	'SESSAO_INVALIDA',
	'MUITAS_REQUISICOES',
	'ROTA_NAO_ENCONTRADA',
	'JORNADA_NAO_ENCONTRADA',
	'EMPREENDIMENTO_NAO_ENCONTRADO',
	'EMPREENDIMENTO_INDISPONIVEL',
	'UNIDADE_INDISPONIVEL',
	'INTERESSE_JA_REGISTRADO',
	'ENTRADA_INVALIDA',
	'SAIDA_INVALIDA',
	'AUDITORIA_NAO_REGISTRADA',
	// a identidade (task 29, frente 4): `identidade/handlers/external.ts`
	'PROVA_DE_VIDA_EM_EXCESSO',
	'PROVA_DE_VIDA_INDISPONIVEL',
	'PROVA_DE_VIDA_NAO_CONFIGURADA',
	'SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA',
	'TRANSICAO_INVALIDA',
]

describe('mensagemDoErro', () => {
	it('todo código das rotas do app tem mensagem própria', () => {
		expect([...CODIGOS_CONHECIDOS].sort()).toEqual([...DAS_ROTAS_DO_APP].sort())
		for (const codigo of DAS_ROTAS_DO_APP)
			expect(mensagemDoErro(new ErroDaApi(400, codigo))).not.toBe(mensagemDoErro(new ErroDaApi(400, 'X')))
	})

	it('CODIGO_INVALIDO diz quantas tentativas restam', () => {
		expect(mensagemDoErro(new ErroDaApi(422, 'CODIGO_INVALIDO', { tentativasRestantes: '1' }))).toBe(
			'Código errado. Resta 1 tentativa.',
		)
		expect(mensagemDoErro(new ErroDaApi(422, 'CODIGO_INVALIDO', { tentativasRestantes: '3' }))).toBe(
			'Código errado. Restam 3 tentativas.',
		)
		expect(mensagemDoErro(new ErroDaApi(422, 'CODIGO_INVALIDO'))).toBe('Código errado.')
	})

	it('com zero tentativas, manda pedir outro código, nunca "Restam 0 tentativas"', () => {
		expect(mensagemDoErro(new ErroDaApi(422, 'CODIGO_INVALIDO', { tentativasRestantes: '0' }))).toBe(
			'Código errado. Peça um código novo.',
		)
	})

	it('o erro depois do commit não manda repetir: pode ter dado certo', () => {
		for (const codigo of ['SAIDA_INVALIDA', 'AUDITORIA_NAO_REGISTRADA'])
			expect(mensagemDoErro(new ErroDaApi(500, codigo))).toBe(
				'Pode ter dado certo. Confira antes de tentar de novo.',
			)
	})

	it('nenhuma mensagem pede um controle que o app não tem (revisão do plano, J10)', () => {
		for (const codigo of DAS_ROTAS_DO_APP)
			expect(mensagemDoErro(new ErroDaApi(409, codigo))).not.toMatch(/Atualize/)
	})

	it('código desconhecido e erro qualquer caem na genérica', () => {
		expect(mensagemDoErro(new ErroDaApi(500, 'NOVO_DA_API'))).toBe('Não foi possível agora. Tente de novo.')
		expect(mensagemDoErro(new Error('x'))).toBe('Não foi possível agora. Tente de novo.')
	})

	it('rede tem mensagem própria', () => {
		expect(mensagemDoErro(new ErroDeRede())).toBe('Sem conexão. Confira a internet e tente de novo.')
	})
})
