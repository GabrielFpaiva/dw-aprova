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
 * carteira de quem cadastra. Nome, CPF e telefone são obrigatórios; o e-mail, não. Sem consulta de
 * crédito nem consentimento: o lead é quem ainda não autorizou nada (a B14 é que consulta).
 */
export interface ValoresDoLead {
	nome: string
	cpf: string
	telefone: string
	email: string
}

export type CampoDoLead = keyof ValoresDoLead

/** As mensagens de cada campo, as mesmas da B14 (`cadastroDeCliente.ts`), antes de enviar. */
export function validarLead(v: ValoresDoLead): Partial<Record<CampoDoLead, string>> {
	const porCampo: Record<CampoDoLead, string | undefined> = {
		nome: erroDoNome(v.nome)?.mensagem,
		cpf: erroDoCpf(v.cpf)?.mensagem,
		telefone: erroDoTelefone(v.telefone)?.mensagem,
		email: v.email.trim() ? erroDoEmail(v.email)?.mensagem : undefined,
	}
	const erros: Partial<Record<CampoDoLead, string>> = {}
	for (const campo of Object.keys(porCampo) as CampoDoLead[]) {
		const erro = porCampo[campo]
		if (erro) erros[campo] = erro
	}
	return erros
}

/** O corpo do `POST /leads/cadastro`, sem máscara. O e-mail em branco fica de fora: a API o recusaria. */
export function corpoDoLead(v: ValoresDoLead) {
	const email = v.email.trim()
	return {
		nome: v.nome.trim(),
		cpf: somenteDigitos(v.cpf),
		telefone: somenteDigitos(v.telefone),
		...(email ? { email } : {}),
	}
}

/**
 * O 409 do CPF repetido, lido como a B14 lê (`cpfRepetido`): da carteira, a mensagem e o id do cliente
 * para o diálogo oferecer "Abrir o cliente"; de outra carteira, ou de ninguém, só a mensagem.
 */
export function cpfRepetidoNoLead(
	erro: unknown,
	/** O Dono vê todos os clientes: o 409 dele sempre traz o id, e o texto não fala em carteira. */
	doDono = false,
): { mensagem: string; clienteId?: string } | null {
	if (!(erro instanceof ErroDaApi)) return null
	const repetido = cpfRepetido(erro.codigo, erro.detalhes)
	if (!repetido) return null
	if (repetido.tipo === 'fora-da-carteira') return { mensagem: CPF_DE_OUTRA_CARTEIRA.mensagem }
	const mensagem = doDono ? 'Esse CPF já é cliente.' : 'Esse CPF já é cliente da sua carteira.'
	return repetido.tipo === 'na-carteira' ? { mensagem, clienteId: repetido.clienteId } : { mensagem }
}

/** O erro que não é de campo, no rodapé do diálogo (`useAcao`). */
export function mensagemDoCadastroDeLead(erro: unknown): string {
	return mensagemDaAcao(erro, e => {
		const codigo = e instanceof ErroDaApi ? e.codigo : null
		if (codigo === 'ENTRADA_INVALIDA') return 'A API recusou algum campo. Confira os dados e tente de novo.'
		// só o Dono recebe: o lead dele vai para um corretor ativo
		if (codigo === 'SEM_CORRETOR_ATIVO')
			return 'Não há corretor ativo para receber o lead. Ative um corretor na Equipe e tente de novo.'
		return 'Não foi possível cadastrar o lead. Nada foi salvo — tente de novo.'
	})
}

/**
 * O aviso verde depois do cadastro: o do corretor está em Meus leads (B02). O do Dono foi para o corretor
 * com menos clientes, e o aviso diz isso como a B14 diz do cliente (sem o nome: a API não o devolve).
 */
export function avisoDoLeadCadastrado(nome: string, doDono = false): string {
	return doDono
		? `Lead de ${nome.trim()} cadastrado e já na carteira do corretor com menos clientes.`
		: `Lead de ${nome.trim()} cadastrado. Ele está em Meus leads.`
}
