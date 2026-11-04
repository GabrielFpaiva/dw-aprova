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
import { erroDoPrimeiroImovel, primeiroImovelDoPedido } from './primeiroImovel'

/**
 * O "Novo lead" da B01 (task 18): o `POST /leads/cadastro` cria o cliente do Hub e o lead dele, na
 * carteira de quem cadastra. Nome e telefone são obrigatórios. O CPF é opcional desde 04/11 (no primeiro
 * contato a pessoa só deixa o WhatsApp): sem ele, o lead nasce sem cliente, e o e-mail e o primeiro imóvel
 * (task 84), que moram no cliente, nem são pedidos. Com CPF, o primeiro imóvel é obrigatório. Sem análise de
 * crédito desde a task 58 (o Serasa saiu do fluxo): o diálogo não pede autorização de consulta.
 */
export interface ValoresDoLead {
	nome: string
	cpf: string
	telefone: string
	email: string
	/** Um dos `ORIGENS_DO_LEAD`, ou `''` enquanto ninguém escolheu (opcional). */
	origem: string
	/** O texto livre do corretor, até 500 caracteres (opcional). */
	observacao: string
	/** "É o primeiro imóvel?" (task 84): `'SIM'`, `'NAO'` ou `''` enquanto não respondeu. Obrigatório. */
	primeiroImovel: string
}

export type CampoDoLead = keyof ValoresDoLead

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

/** O CPF em branco: o lead nasce sem cliente, e o diálogo esconde o e-mail e o primeiro imóvel. */
export const leadSemCpf = (v: Pick<ValoresDoLead, 'cpf'>) => somenteDigitos(v.cpf) === ''

/** As mensagens de cada campo, as mesmas da B14 (`cadastroDeCliente.ts`), antes de enviar. */
export function validarLead(v: ValoresDoLead): Partial<Record<CampoDoLead, string>> {
	const semCpf = leadSemCpf(v)
	const porCampo: Record<CampoDoLead, string | undefined> = {
		nome: erroDoNome(v.nome)?.mensagem,
		cpf: semCpf ? undefined : erroDoCpf(v.cpf)?.mensagem,
		telefone: erroDoTelefone(v.telefone)?.mensagem,
		email: !semCpf && v.email.trim() ? erroDoEmail(v.email)?.mensagem : undefined,
		origem: undefined,
		observacao:
			v.observacao.trim().length > OBSERVACAO_MAXIMA
				? `Use até ${OBSERVACAO_MAXIMA} caracteres na observação.`
				: undefined,
		primeiroImovel: semCpf ? undefined : erroDoPrimeiroImovel(v.primeiroImovel)?.mensagem,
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
 *
 * O `consentimento: true` não é mais declaração de ninguém: a API de antes da task 58 o exige
 * (`z.literal(true)`) e a de agora o ignora. Vai enquanto o site puder subir antes da API; sai numa
 * task seguinte, com a API nova no ar.
 */
export function corpoDoLead(v: ValoresDoLead) {
	const email = v.email.trim()
	const observacao = v.observacao.trim()
	// sem CPF não há cliente: o e-mail e o primeiro imóvel, escondidos na tela, não vão
	const doCliente: { cpf?: string; email?: string; primeiroImovel?: boolean } = leadSemCpf(v)
		? {}
		: {
				cpf: somenteDigitos(v.cpf),
				...(email ? { email } : {}),
				primeiroImovel: primeiroImovelDoPedido(v.primeiroImovel),
			}
	return {
		nome: v.nome.trim(),
		telefone: somenteDigitos(v.telefone),
		...doCliente,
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
export function mensagemDoCadastroDeLead(
	erro: unknown,
	/**
	 * O pedido foi sem CPF. Se o site entra no ar antes da API, a de antes ainda exige o CPF e responde 400
	 * (Codex na #362): a mensagem dá a saída que funciona nas duas.
	 */
	semCpf = false,
): string {
	return mensagemDaAcao(erro, e => {
		const codigo = e instanceof ErroDaApi ? e.codigo : null
		if (codigo === 'ENTRADA_INVALIDA' && semCpf)
			return 'O cadastro sem CPF ainda não está disponível. Informe o CPF ou tente de novo em alguns minutos.'
		if (codigo === 'ENTRADA_INVALIDA') return 'A API recusou algum campo. Confira os dados e tente de novo.'
		// o índice de um lead sem CPF por WhatsApp; com CPF, o lead nasce com cliente e não esbarra nele
		if (codigo === 'TELEFONE_DE_OUTRO_LEAD')
			return 'Já existe um lead sem CPF com esse WhatsApp. Informe o CPF para cadastrar mesmo assim.'
		// só o Gerente recebia, da API de antes da task 60 (o lead dele ia para um corretor ativo)
		if (codigo === 'SEM_CORRETOR_ATIVO')
			return 'Não há corretor ativo para receber o lead. Ative um corretor na Equipe e tente de novo.'
		return 'Não foi possível cadastrar o lead. Nada foi salvo — tente de novo.'
	})
}

/**
 * O aviso verde depois do cadastro. O do Gerente diz para onde o lead foi, como a B14 diz do cliente: a
 * fila de leads, sem corretor (task 60).
 */
export function avisoDoLeadCadastrado(nome: string, doGerente: boolean): string {
	const lead = `Lead de ${nome.trim()} cadastrado`
	return doGerente
		? `${lead} e já na fila de leads, esperando um corretor.`
		: `${lead}. Ele está em Meus leads.`
}
