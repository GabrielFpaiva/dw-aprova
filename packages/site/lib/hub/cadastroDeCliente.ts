import type {
	CampoDoCliente,
	ErroDoCampo,
	ModoDoCadastro,
	ResultadoDeCredito,
	ValoresDoCliente,
} from '@/components/hub/admin/NovoCliente'

export type ValoresDoCadastro = ValoresDoCliente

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
	modo: ModoDoCadastro = 'admin',
): Partial<Record<CampoDoCliente, ErroDoCampo>> {
	const erros: Partial<Record<CampoDoCliente, ErroDoCampo>> = {}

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

	// O corretor não escolhe responsável: o cliente nasce na carteira de quem cadastrou.
	if (modo === 'admin' && !v.corretorId)
		erros.corretorId = { mensagem: 'Escolha o corretor responsável.', pendencia: 'Sem corretor' }

	if (!v.consentimento)
		erros.consentimento = {
			mensagem: 'Confirme que a pessoa autorizou a consulta do CPF.',
			pendencia: 'Falta confirmar',
		}

	return erros
}

/**
 * O que o `POST /clientes` devolveu sobre a consulta de crédito. Resposta sem o campo é
 * `SEM_RESPOSTA`, e não `LIBERADO`: enquanto a API da consulta não existe, o estado honesto é o de
 * quem não sabe. `FALHOU` é o bureau sem responder, que a rotina de reconsulta resolve depois.
 */
export function resultadoDoCredito(resposta: {
	credito?: { resultado?: string } | null
}): ResultadoDeCredito {
	switch (resposta.credito?.resultado) {
		case 'LIBERADO':
			return 'LIBERADO'
		case 'BLOQUEADO':
			return 'BLOQUEADO'
		default:
			return 'SEM_RESPOSTA'
	}
}
