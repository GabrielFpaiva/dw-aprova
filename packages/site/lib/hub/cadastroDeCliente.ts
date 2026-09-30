import type { CampoComErro, CampoDoCliente, ErroDoCampo } from '@/components/hub/dono/NovoCliente'
import { ehEstadoCivil } from './estadoCivil'

export type ValoresDoCadastro = Record<CampoDoCliente, string> & {
	/** A caixa "Confirmo que a pessoa autorizou a consulta do CPF". */
	consentimento: boolean
}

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

/** Os limites do schema da API (`CadastrarClienteInputSchema`, `EmailSchema`): a tela não manda o que ela recusa. */
export const NOME_MAXIMO = 120
export const EMAIL_MAXIMO = 160

/**
 * A regra do `z.email()` do Zod 4, que o `EmailSchema` da API usa (`zod/v4/core/regexes.ts`, `email`).
 * O site não depende do Zod; a cópia existe para a tela não mandar o que a API recusa (review do
 * Codex na #151: `marcos..vieira@example.com` e `marcos@example.c` passavam aqui e voltavam como
 * `ENTRADA_INVALIDA`). Trocar o Zod da API pede conferir esta linha.
 */
export const EMAIL_DA_API =
	/^(?!\.)(?!.*\.\.)([A-Za-z0-9_\x27+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/

/**
 * Um campo por vez, para a B14 e o "Novo lead" da B01 (`cadastroDeLead.ts`) dizerem o mesmo do mesmo
 * dado. Onde o pen escreveu a mensagem (CPF incompleto, e-mail sem domínio), é a dele.
 */
export function erroDoNome(nome: string): ErroDoCampo | undefined {
	const limpo = nome.trim()
	if (limpo.length < 2) return { mensagem: 'Informe o nome completo.', pendencia: 'Nome em branco' }
	if (limpo.length > NOME_MAXIMO)
		return { mensagem: `Use até ${NOME_MAXIMO} caracteres no nome.`, pendencia: 'Nome longo demais' }
	return undefined
}

export function erroDoCpf(valor: string): ErroDoCampo | undefined {
	const cpf = somenteDigitos(valor)
	if (cpf.length === 0) return { mensagem: 'Informe o CPF.', pendencia: 'CPF em branco' }
	if (cpf.length < 11)
		return {
			mensagem: 'CPF incompleto. Confira os 11 dígitos.',
			pendencia: cpf.length === 10 ? 'Faltou um dígito' : 'Faltam dígitos',
		}
	if (!cpfConfere(cpf))
		return { mensagem: 'CPF inválido. Confira os números.', pendencia: 'Dígitos não conferem' }
	return undefined
}

export function erroDoTelefone(valor: string): ErroDoCampo | undefined {
	const telefone = somenteDigitos(valor)
	if (telefone.length === 0) return { mensagem: 'Informe o telefone.', pendencia: 'Telefone em branco' }
	if (telefone.length < 10)
		return { mensagem: 'Telefone incompleto. Inclua o DDD.', pendencia: 'Faltam dígitos' }
	return undefined
}

/** O e-mail preenchido; em branco é a B14 quem recusa (no lead ele é opcional). */
export function erroDoEmail(valor: string): ErroDoCampo | undefined {
	const email = valor.trim()
	if (email.length === 0) return { mensagem: 'Informe o e-mail.', pendencia: 'E-mail em branco' }
	if (!email.includes('@')) return { mensagem: 'Falta o @ do e-mail.', pendencia: 'Endereço sem @' }
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
		return { mensagem: 'Falta o domínio depois do @.', pendencia: 'Endereço sem domínio' }
	if (!EMAIL_DA_API.test(email))
		return { mensagem: 'E-mail inválido. Confira o endereço.', pendencia: 'Endereço inválido' }
	if (email.length > EMAIL_MAXIMO)
		return { mensagem: `Use até ${EMAIL_MAXIMO} caracteres no e-mail.`, pendencia: 'E-mail longo demais' }
	return undefined
}

/** O estado civil escolhido no select (task 57); vazio é "ainda não escolheu". */
export function erroDoEstadoCivil(valor: string): ErroDoCampo | undefined {
	if (!valor) return { mensagem: 'Escolha o estado civil.', pendencia: 'Estado civil em branco' }
	if (!ehEstadoCivil(valor))
		return { mensagem: 'Escolha uma das opções.', pendencia: 'Estado civil inválido' }
	return undefined
}

/**
 * O que a A14.2 mostra antes de enviar: a mensagem embaixo do campo e a linha em Pendências.
 * A API confere de novo — isto só evita mandar o que ela vai recusar.
 */
export function validarCadastro(v: ValoresDoCadastro): Partial<Record<CampoComErro, ErroDoCampo>> {
	const erros: Partial<Record<CampoComErro, ErroDoCampo>> = {}
	const porCampo = {
		nome: erroDoNome(v.nome),
		cpf: erroDoCpf(v.cpf),
		telefone: erroDoTelefone(v.telefone),
		email: erroDoEmail(v.email),
		estadoCivil: erroDoEstadoCivil(v.estadoCivil),
	}
	for (const [campo, erro] of Object.entries(porCampo)) if (erro) erros[campo as CampoComErro] = erro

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
 * O corpo do `POST /clientes`, sem máscara. Sem `corretorId`: só o corretor cadastra, e a API pega o
 * dele do login.
 */
export function corpoDoCadastro(v: ValoresDoCadastro) {
	return {
		nome: v.nome.trim(),
		cpf: somenteDigitos(v.cpf),
		telefone: somenteDigitos(v.telefone),
		email: v.email.trim(),
		estadoCivil: v.estadoCivil,
		consentimento: true as const,
	}
}

/**
 * O erro do campo CPF quando ele está fora da carteira de quem cadastra (A14.1 da spec
 * `2026-09-23-hub-sem-admin-design.md`): nenhum dado do cliente, nem de quem é. A API responde o
 * mesmo `CLIENTE_FORA_DA_CARTEIRA` para o cliente de outro corretor e para o que ainda não tem
 * corretor, então o texto vale para os dois; "com outro corretor" mentia no segundo (anexo B da
 * supertask de 29/09, item 23). O estado desenhado no pen chega com a A14 do corretor (86e3cugk4);
 * até lá, a tela usa o erro de campo da A14.2.
 */
export const CPF_DE_OUTRA_CARTEIRA: ErroDoCampo = {
	mensagem: 'CPF já cadastrado fora da sua carteira. Fale com o Dono.',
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
