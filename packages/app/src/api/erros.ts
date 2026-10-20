/** Resposta da API com status de erro. `codigo` é o `error` do corpo; `extras`, o resto (ex.: `tentativasRestantes`). */
export class ErroDaApi extends Error {
	constructor(
		readonly status: number,
		readonly codigo: string,
		readonly extras: Record<string, unknown> = {},
	) {
		super(codigo)
		this.name = 'ErroDaApi'
	}
}

/** O pedido nem chegou: sem rede, DNS, CORS. Nunca apaga a sessão. */
export class ErroDeRede extends Error {
	constructor() {
		super('rede')
		this.name = 'ErroDeRede'
	}
}

const GENERICA = 'Não foi possível agora. Tente de novo.'
/** O erro que o `Handler` só descobre depois do commit: a escrita pode ter valido (`Router`, `ERROS_DEPOIS_DA_ACAO`). */
const DEPOIS_DA_ACAO = 'Pode ter dado certo. Confira antes de tentar de novo.'

const MENSAGENS: Record<string, string> = {
	TERMOS_DESATUALIZADOS: 'Os termos mudaram. Leia e autorize de novo para continuar.',
	CODIGO_INVALIDO: 'Código errado.',
	DESAFIO_EXPIRADO: 'O código venceu. Peça outro.',
	DESAFIO_INVALIDO: 'O código venceu. Peça outro.',
	IDENTIFICACAO_EM_EXCESSO: 'Muitas tentativas. Espere alguns minutos e tente de novo.',
	MUITAS_REQUISICOES: 'Muitas tentativas. Espere um minuto e tente de novo.',
	ENVIO_INDISPONIVEL: 'Não conseguimos mandar o e-mail agora. Tente de novo.',
	SESSAO_INVALIDA: 'Sua sessão terminou. Entre de novo com o seu CPF.',
	ROTA_NAO_ENCONTRADA: 'O aplicativo ainda não está disponível. Volte em breve.',
	JORNADA_NAO_ENCONTRADA: 'Não achamos o seu cadastro. Entre de novo com o seu CPF.',
	EMPREENDIMENTO_NAO_ENCONTRADO: 'Este imóvel não está mais disponível.',
	EMPREENDIMENTO_INDISPONIVEL: 'Este imóvel não está mais disponível.',
	UNIDADE_INDISPONIVEL: 'Este imóvel não está mais disponível.',
	INTERESSE_JA_REGISTRADO: 'Você já mandou interesse neste imóvel. A equipe da DW vai falar com você.',
	ENTRADA_INVALIDA: 'Confira os dados e tente de novo.',
	SAIDA_INVALIDA: DEPOIS_DA_ACAO,
	AUDITORIA_NAO_REGISTRADA: DEPOIS_DA_ACAO,
	// a identidade (task 29, frente 4)
	PROVA_DE_VIDA_EM_EXCESSO: 'Você já tentou muitas vezes hoje. Fale com a DW para continuar.',
	PROVA_DE_VIDA_INDISPONIVEL: 'Não foi possível abrir a verificação agora. Tente de novo em alguns minutos.',
	PROVA_DE_VIDA_NAO_CONFIGURADA: 'Em breve você confirma sua identidade por aqui.',
	SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA: 'Comece a verificação de novo.',
	// quem recebe isto relê a jornada e vai para onde ela está (J10): a mensagem não pede para "atualizar"
	TRANSICAO_INVALIDA: 'Essa etapa já mudou.',
}

export const CODIGOS_CONHECIDOS = Object.keys(MENSAGENS)

/** Toda mensagem do app mora aqui. Código que o app não conhece (API à frente) cai na genérica, nunca em branco. */
export function mensagemDoErro(erro: unknown): string {
	if (erro instanceof ErroDeRede) return 'Sem conexão. Confira a internet e tente de novo.'
	if (!(erro instanceof ErroDaApi)) return GENERICA
	if (erro.codigo === 'CODIGO_INVALIDO') {
		const n = Number(erro.extras.tentativasRestantes)
		if (erro.extras.tentativasRestantes !== undefined && Number.isFinite(n)) {
			// sem tentativa, o desafio está esgotado: só um código novo serve
			if (n <= 0) return 'Código errado. Peça um código novo.'
			return `Código errado. ${n === 1 ? 'Resta 1 tentativa' : `Restam ${n} tentativas`}.`
		}
	}
	return MENSAGENS[erro.codigo] ?? GENERICA
}
