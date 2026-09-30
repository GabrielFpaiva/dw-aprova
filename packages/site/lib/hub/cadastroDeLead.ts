import { ErroDaApi } from './api'
import {
	CPF_DE_OUTRA_CARTEIRA,
	cpfRepetido,
	erroDoCpf,
	erroDoEmail,
	erroDoNome,
	erroDoTelefone,
	somenteDigitos,
} from './cadastroDeCliente'
import { mensagemDaAcao } from './falhas'

/**
 * O "Novo lead" da B01 (task 18): o `POST /leads/cadastro` cria o cliente do Hub e o lead dele, na
 * carteira de quem cadastra. Nome, CPF e telefone são obrigatórios; o e-mail, não. A autorização da
 * consulta de crédito é obrigatória (decisão de 30/09): com o bureau, o cadastro analisa o crédito
 * sozinho, depois de gravar.
 */
export interface ValoresDoLead {
	nome: string
	cpf: string
	telefone: string
	email: string
	/** "O cliente autorizou a consulta de crédito." */
	consentimento: boolean
	/** Um dos `ORIGENS_DO_LEAD`, ou `''` enquanto ninguém escolheu (opcional). */
	origem: string
	/** O texto livre do corretor, até 500 caracteres (opcional). */
	observacao: string
}

export type CampoDoLead = keyof ValoresDoLead
/** Os campos digitados; a autorização é a caixa. */
export type CampoDeTextoDoLead = Exclude<CampoDoLead, 'consentimento'>

/** De onde o lead veio: o enum `OrigemDoLead` da API, na mesma ordem, com o rótulo da tela. */
export const ORIGENS_DO_LEAD = [
	{ valor: 'INDICACAO', rotulo: 'Indicação' },
	{ valor: 'PLANTAO_LOJA', rotulo: 'Plantão/loja' },
	{ valor: 'INSTAGRAM', rotulo: 'Instagram' },
	{ valor: 'FACEBOOK', rotulo: 'Facebook' },
	{ valor: 'WHATSAPP', rotulo: 'WhatsApp' },
	{ valor: 'SITE', rotulo: 'Site' },
	{ valor: 'OUTRO', rotulo: 'Outro' },
] as const

/** O rótulo da origem gravada; o lead do app, ou o antigo, não tem. */
export function rotuloDaOrigem(origem: string | null): string | null {
	if (!origem) return null
	return ORIGENS_DO_LEAD.find(o => o.valor === origem)?.rotulo ?? origem
}

/** O `max(500)` do schema da API. */
export const OBSERVACAO_MAXIMA = 500

/** O que a análise automática deu (`credito` do `POST /leads/cadastro`); `null` é o bureau desligado. */
export type CreditoDoLead = 'LIBERADO' | 'BLOQUEADO' | 'PENDENTE' | null

/** As mensagens de cada campo, as mesmas da B14 (`cadastroDeCliente.ts`), antes de enviar. */
export function validarLead(v: ValoresDoLead): Partial<Record<CampoDoLead, string>> {
	const porCampo: Record<CampoDoLead, string | undefined> = {
		nome: erroDoNome(v.nome)?.mensagem,
		cpf: erroDoCpf(v.cpf)?.mensagem,
		telefone: erroDoTelefone(v.telefone)?.mensagem,
		email: v.email.trim() ? erroDoEmail(v.email)?.mensagem : undefined,
		consentimento: v.consentimento ? undefined : 'Confirme que o cliente autorizou a consulta de crédito.',
		origem: undefined,
		observacao:
			v.observacao.trim().length > OBSERVACAO_MAXIMA
				? `Use até ${OBSERVACAO_MAXIMA} caracteres na observação.`
				: undefined,
	}
	const erros: Partial<Record<CampoDoLead, string>> = {}
	for (const campo of Object.keys(porCampo) as CampoDoLead[]) {
		const erro = porCampo[campo]
		if (erro) erros[campo] = erro
	}
	return erros
}

/**
 * O corpo do `POST /leads/cadastro`, sem máscara. O e-mail, a origem e a observação em branco ficam de
 * fora: são opcionais, e a API recusaria a string vazia no e-mail e na origem.
 */
export function corpoDoLead(v: ValoresDoLead) {
	const email = v.email.trim()
	const observacao = v.observacao.trim()
	return {
		nome: v.nome.trim(),
		cpf: somenteDigitos(v.cpf),
		telefone: somenteDigitos(v.telefone),
		...(email ? { email } : {}),
		consentimento: true as const,
		...(v.origem ? { origem: v.origem } : {}),
		...(observacao ? { observacao } : {}),
	}
}

/**
 * O 409 do CPF repetido, lido como a B14 lê (`cpfRepetido`): da carteira, a mensagem e o id do cliente
 * para o diálogo oferecer "Abrir o cliente"; de outra carteira, ou de ninguém, só a mensagem.
 */
export function cpfRepetidoNoLead(
	erro: unknown,
	/** O Gerente vê todos os clientes: o 409 dele sempre traz o id, e o texto não fala em carteira. */
	doGerente = false,
): { mensagem: string; clienteId?: string } | null {
	if (!(erro instanceof ErroDaApi)) return null
	const repetido = cpfRepetido(erro.codigo, erro.detalhes)
	if (!repetido) return null
	if (repetido.tipo === 'fora-da-carteira') return { mensagem: CPF_DE_OUTRA_CARTEIRA.mensagem }
	const mensagem = doGerente ? 'Esse CPF já é cliente.' : 'Esse CPF já é cliente da sua carteira.'
	return repetido.tipo === 'na-carteira' ? { mensagem, clienteId: repetido.clienteId } : { mensagem }
}

/** O erro que não é de campo, no rodapé do diálogo (`useAcao`). */
export function mensagemDoCadastroDeLead(erro: unknown): string {
	return mensagemDaAcao(erro, e => {
		const codigo = e instanceof ErroDaApi ? e.codigo : null
		if (codigo === 'ENTRADA_INVALIDA') return 'A API recusou algum campo. Confira os dados e tente de novo.'
		// só o Gerente recebe: o lead dele vai para um corretor ativo
		if (codigo === 'SEM_CORRETOR_ATIVO')
			return 'Não há corretor ativo para receber o lead. Ative um corretor na Equipe e tente de novo.'
		return 'Não foi possível cadastrar o lead. Nada foi salvo — tente de novo.'
	})
}

/**
 * O aviso verde depois do cadastro, com o que a análise de crédito deu. O do Gerente diz para onde o lead
 * foi, como a B14 diz do cliente (sem o nome do corretor: a API não o devolve).
 */
export function avisoDoLeadCadastrado(nome: string, doGerente: boolean, credito: CreditoDoLead): string {
	const lead = `Lead de ${nome.trim()} cadastrado`
	const onde = doGerente ? ' na carteira do corretor com menos clientes' : ''
	switch (credito) {
		case 'LIBERADO':
			return `${lead}${onde}, com o crédito aprovado${doGerente ? '.' : ': já pode negociar.'}`
		case 'BLOQUEADO':
			return `${lead}${onde}, com o crédito reprovado${doGerente ? '.' : '. Ele está em Meus leads.'}`
		case 'PENDENTE':
			return doGerente
				? `${lead}${onde}. A análise de crédito não respondeu: o corretor tenta de novo.`
				: `${lead}. A análise de crédito não respondeu: tente de novo em Meus leads.`
		default:
			return doGerente
				? `${lead} e já na carteira do corretor com menos clientes.`
				: `${lead}. Ele está em Meus leads.`
	}
}

/** O aviso verde do "Tentar de novo" da B02; pendente de novo não é sucesso (`null`: vira erro). */
export function avisoDaNovaTentativa(credito: Exclude<CreditoDoLead, null>): string | null {
	if (credito === 'LIBERADO') return 'Crédito aprovado: o lead foi liberado.'
	if (credito === 'BLOQUEADO') return 'Crédito reprovado: o lead segue na fila.'
	return null
}

/**
 * A consulta segue sem resposta: a rotina tenta sozinha, e o bureau só é chamado de novo depois do
 * intervalo entre tentativas (1 hora, `credito/regras.ts` da API).
 */
export const CONSULTA_AINDA_PENDENTE =
	'A consulta ainda não respondeu. O Hub tenta de novo sozinho, e a próxima tentativa manual sai em até 1 hora.'

/** As recusas do `POST /leads/:id/credito`. */
export function mensagemDaNovaTentativa(erro: unknown): string {
	return mensagemDaAcao(erro, e => {
		const codigo = e instanceof ErroDaApi ? e.codigo : null
		if (codigo === 'CONSULTA_NAO_PENDENTE') return 'A consulta deste lead já respondeu. Atualize a página.'
		if (codigo === 'BUREAU_NAO_CONFIGURADO')
			return 'A consulta de crédito foi desligada. Libere o lead com o motivo.'
		if (codigo === 'LEAD_NAO_ENCONTRADO') return 'Este lead não está mais na sua fila. Atualize a página.'
		return 'Não foi possível tentar a consulta agora. Tente de novo.'
	})
}
