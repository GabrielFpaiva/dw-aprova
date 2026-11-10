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
	// task 31: as leituras da compra, o Perfil e os documentos da segunda leva
	'NEGOCIACAO_NAO_ENCONTRADA',
	'INTERESSE_NAO_ENCONTRADO',
	'PROCESSO_NAO_ENCONTRADO',
	'CLIENTE_NAO_ENCONTRADO',
	'TIPO_NAO_EXIGIDO',
	'ENVIO_PELO_CORRETOR',
	'DOCUMENTO_JA_ANEXADO',
	'ARQUIVO_ACIMA_DO_LIMITE',
	'DOCUMENTO_NAO_ENVIADO',
	'ENVIO_ABANDONADO',
	'ARQUIVO_DO_DOCUMENTO_INVALIDO',
	'DOCUMENTO_NAO_ENCONTRADO',
	// a identidade (task 29, frente 4): `identidade/handlers/external.ts`
	'PROVA_DE_VIDA_EM_EXCESSO',
	'PROVA_DE_VIDA_INDISPONIVEL',
	'PROVA_DE_VIDA_NAO_CONFIGURADA',
	'SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA',
	'TRANSICAO_INVALIDA',
	// a pré-aprovação (task 29, frente 4): `jornada/handlers/external.ts` e `/documentos/onboarding`
	'DOCUMENTOS_INCOMPLETOS',
	'RENDA_INVALIDA',
	'TELEFONE_DE_OUTRO_LEAD',
	'TIPO_RENDA_NAO_ESCOLHIDO',
	// task 106 (D): `cliente/handlers/external.ts`, `PUT /cliente/estado-civil`
	'ESTADO_CIVIL_JA_DECLARADO',
	// task 119 (D-3): `POST /jornada/conta` sem corpo e sem nome ou WhatsApp no cadastro
	'CONTATO_NAO_INFORMADO',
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

	/** I3 da revisão do plano da 31: o limite que vale é o da G05, que a recusa traz; os 50 MB são só o teto. */
	it('o arquivo grande demais diz o limite que a API mandou, e nenhum número sem ele', () => {
		expect(mensagemDoErro(new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE', { limiteMb: '10' }))).toBe(
			'Arquivo grande demais. Envie um de até 10 MB.',
		)
		expect(mensagemDoErro(new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE'))).toBe(
			'Arquivo grande demais. Envie um arquivo menor.',
		)
		expect(mensagemDoErro(new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE', { limiteMb: 'x' }))).toBe(
			'Arquivo grande demais. Envie um arquivo menor.',
		)
	})

	/** O texto da D-10 emendada: o cliente do app pode não ter corretor, então quem troca é a DW. */
	it('o estado civil já declarado manda falar com a DW', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'ESTADO_CIVIL_JA_DECLARADO'))).toBe(
			'O seu estado civil já foi registrado. Se precisar mudar, fale com a DW.',
		)
	})

	it('rede tem mensagem própria', () => {
		expect(mensagemDoErro(new ErroDeRede())).toBe('Sem conexão. Confira a internet e tente de novo.')
	})
})
