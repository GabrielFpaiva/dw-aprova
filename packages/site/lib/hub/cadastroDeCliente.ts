import type {
	CampoComErro,
	CampoDoCliente,
	ClienteExistente,
	ErroDoCampo,
} from '@/components/hub/admin/NovoCliente'
import { ETAPA_CLIENTE, type EtapaCliente } from '@/components/hub/etapas'
import { data } from './formatar'

export type ValoresDoCadastro = Record<CampoDoCliente, string> & {
	/** A caixa "Confirmo que a pessoa autorizou a consulta do CPF". */
	consentimento: boolean
}

/** Quem cadastra: o administrador escolhe o corretor; o corretor cadastra na própria carteira (B14). */
export type QuemCadastra = 'ADMIN_GERAL' | 'CORRETOR'

export function somenteDigitos(valor: string): string {
	return valor.replace(/\D/g, '')
}

/** "529.982.247-25", montado enquanto se digita. */
export function mascararCpf(valor: string): string {
	const d = somenteDigitos(valor).slice(0, 11)
	return (
		[d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join('.') +
		(d.length > 9 ? `-${d.slice(9)}` : '')
	)
}

/** "(83) 9 9912-4477", como no pen; fixo com 10 dígitos fica "(83) 3212-4477". */
export function mascararTelefone(valor: string): string {
	const d = somenteDigitos(valor).slice(0, 11)
	if (d.length <= 2) return d ? `(${d}` : ''
	const ddd = `(${d.slice(0, 2)}) `
	const resto = d.slice(2)
	if (d.length === 11) return `${ddd}${resto[0]} ${resto.slice(1, 5)}-${resto.slice(5)}`
	return resto.length > 4 ? `${ddd}${resto.slice(0, 4)}-${resto.slice(4)}` : `${ddd}${resto}`
}

/** O mesmo dígito verificador que a API confere (`shared/objects/CPF.ts`). */
function cpfConfere(digitos: string): boolean {
	if (digitos.length !== 11 || /^(\d)\1{10}$/.test(digitos)) return false
	const n = [...digitos].map(Number)
	const dv = (ate: number) => {
		const soma = n.slice(0, ate).reduce((total, d, i) => total + d * (ate + 1 - i), 0)
		const resto = (soma * 10) % 11
		return resto === 10 ? 0 : resto
	}
	return dv(9) === n[9] && dv(10) === n[10]
}

/**
 * O que a A14.2 mostra antes de enviar: a mensagem embaixo do campo e a linha em Pendências.
 * Onde o pen escreveu a mensagem (CPF incompleto, e-mail sem domínio), é a dele. A API confere de
 * novo — isto só evita mandar o que ela vai recusar.
 */
export function validarCadastro(
	v: ValoresDoCadastro,
	quem: QuemCadastra = 'ADMIN_GERAL',
): Partial<Record<CampoComErro, ErroDoCampo>> {
	const erros: Partial<Record<CampoComErro, ErroDoCampo>> = {}

	if (v.nome.trim().length < 2)
		erros.nome = { mensagem: 'Informe o nome completo.', pendencia: 'Nome em branco' }

	const cpf = somenteDigitos(v.cpf)
	if (cpf.length === 0) erros.cpf = { mensagem: 'Informe o CPF.', pendencia: 'CPF em branco' }
	else if (cpf.length < 11)
		erros.cpf = {
			mensagem: 'CPF incompleto. Confira os 11 dígitos.',
			pendencia: cpf.length === 10 ? 'Faltou um dígito' : 'Faltam dígitos',
		}
	else if (!cpfConfere(cpf))
		erros.cpf = { mensagem: 'CPF inválido. Confira os números.', pendencia: 'Dígitos não conferem' }

	const telefone = somenteDigitos(v.telefone)
	if (telefone.length === 0)
		erros.telefone = { mensagem: 'Informe o telefone.', pendencia: 'Telefone em branco' }
	else if (telefone.length < 10)
		erros.telefone = { mensagem: 'Telefone incompleto. Inclua o DDD.', pendencia: 'Faltam dígitos' }

	const email = v.email.trim()
	if (email.length === 0) erros.email = { mensagem: 'Informe o e-mail.', pendencia: 'E-mail em branco' }
	else if (!email.includes('@'))
		erros.email = { mensagem: 'Falta o @ do e-mail.', pendencia: 'Endereço sem @' }
	else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
		erros.email = { mensagem: 'Falta o domínio depois do @.', pendencia: 'Endereço sem domínio' }

	if (quem === 'ADMIN_GERAL' && !v.corretorId)
		erros.corretorId = { mensagem: 'Escolha o corretor responsável.', pendencia: 'Sem corretor' }

	/**
	 * Obrigatória sempre, com ou sem bureau configurado: a API só a exige com o Serasa ligado
	 * (`CONSENTIMENTO_OBRIGATORIO`), mas a spec de crédito deixa a exigência deixar de depender do
	 * bureau quando a caixa existir — e a tela não sabe se o bureau está ligado.
	 */
	if (!v.consentimento)
		erros.consentimento = {
			mensagem: 'Confirme que a pessoa autorizou a consulta do CPF.',
			pendencia: 'Falta confirmar',
		}

	return erros
}

/**
 * O corpo do `POST /clientes`, sem máscara. O corretor não manda `corretorId`: a API pega o dele do
 * login, e recusa um de outra carteira.
 */
export function corpoDoCadastro(v: ValoresDoCadastro, quem: QuemCadastra) {
	return {
		nome: v.nome.trim(),
		cpf: somenteDigitos(v.cpf),
		telefone: somenteDigitos(v.telefone),
		email: v.email.trim(),
		...(quem === 'ADMIN_GERAL' ? { corretorId: v.corretorId } : {}),
		consentimento: true as const,
	}
}

/**
 * O erro do campo CPF quando ele é de outra carteira. O texto é o da spec
 * (`2026-09-23-hub-sem-admin-design.md`, A14.1): nenhum dado do cliente, nem de quem é. O estado
 * desenhado no pen chega com a A14 do corretor (86e3cugk4); até lá, a tela usa o erro de campo da
 * A14.2.
 */
export const CPF_DE_OUTRA_CARTEIRA: ErroDoCampo = {
	mensagem: 'CPF já cadastrado com outro corretor.',
	pendencia: 'CPF de outra carteira',
}

/** O que a A14 faz com o CPF repetido: abrir o cliente, dizer que é de outra carteira, ou avisar que não dá. */
export type CpfRepetido =
	| { tipo: 'na-carteira'; clienteId: string }
	| { tipo: 'fora-da-carteira' }
	| { tipo: 'sem-id' }

/**
 * Lê o 409 do cadastro (fase 1C). `CLIENTE_JA_CADASTRADO` é o CPF no alcance de quem cadastra, e
 * traz o `clienteId`; `CLIENTE_FORA_DA_CARTEIRA` não traz nada. Sem `clienteId` no primeiro, a API
 * é a de antes da 1C, e a tela não tem o que abrir. Outro código não é CPF repetido.
 */
export function cpfRepetido(
	codigo: string | null,
	detalhes: Readonly<Record<string, unknown>>,
): CpfRepetido | null {
	if (codigo === 'CLIENTE_FORA_DA_CARTEIRA') return { tipo: 'fora-da-carteira' }
	if (codigo !== 'CLIENTE_JA_CADASTRADO') return null
	return typeof detalhes.clienteId === 'string'
		? { tipo: 'na-carteira', clienteId: detalhes.clienteId }
		: { tipo: 'sem-id' }
}

/** Um cliente de `GET /hub/corretor/clientes`, no que o cartão usa. */
export interface ClienteDaCarteira {
	id: string
	nome: string
	cpf: string
	unidade: string | null
	atualizadoEm: Date
	etapa: EtapaCliente
}

/**
 * A14.1 na tela do corretor: o 409 traz o id de um cliente da carteira dele, e a carteira é o que ele
 * lê — o detalhe do administrador (`/hub/admin/clientes/:id`) não é dele. A carteira não tem a data
 * do cadastro nem os interesses, então o cartão diz o que ela tem.
 */
export function cartaoDaCarteira(c: ClienteDaCarteira): ClienteExistente {
	return {
		nome: c.nome,
		detalhe: `${c.cpf} · na sua carteira`,
		quando: `Atualizado em ${data(c.atualizadoEm)}`,
		resumo: c.unidade ? `Unidade ${c.unidade}` : 'Sem unidade em vista',
		etapa: ETAPA_CLIENTE[c.etapa].rotulo,
	}
}
