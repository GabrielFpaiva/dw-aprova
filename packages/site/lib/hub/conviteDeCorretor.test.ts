import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	aceiteCompleto,
	corpoDoConvite,
	dadosDoAceite,
	dadosDoCorretorCompletos,
	dadosParaAceitar,
	errosDoCorretor,
	MAXIMO_DO_CRECI,
	mascararWhatsapp,
	normalizarCreci,
} from './conviteDeCorretor'

const CORRETOR = {
	nome: ' Ana Souza ',
	email: ' ana@dwimoveisjp.com.br ',
	papel: 'CORRETOR',
	creci: ' creci-pb 12345-f ',
	whatsapp: '(83) 9 9912-4477',
	cpf: '529.982.247-25',
}

describe('hub · dados do corretor no aceite do convite (task 64)', () => {
	it('o CRECI vai como a API grava: aparado, espaço único, caixa alta', () => {
		expect(normalizarCreci(' creci-pb   12345-f ')).toBe('CRECI-PB 12345-F')
	})

	it('completo só com CRECI, WhatsApp com DDD e CPF que confere', () => {
		expect(dadosDoCorretorCompletos(CORRETOR)).toBe(true)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: '' })).toBe(false)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, whatsapp: '(83) 9 9912' })).toBe(false)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, cpf: '529.982.247-26' })).toBe(false)
	})

	/** As regras do `CreciSchema` da API (`equipe/objects/DadosDoCorretor.ts`). */
	it('o CRECI segue a regra da API: tem número, só letra, número, espaço, ponto, hífen e barra, até 20', () => {
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: 'CRECI-PB' })).toBe(false)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: '12345#F' })).toBe(false)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: `  ${'1'.repeat(20)}  ` })).toBe(true)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: '1'.repeat(21) })).toBe(false)
	})

	it('pinta o que já é erro, e não o que ainda está pela metade', () => {
		expect(errosDoCorretor({ creci: '', whatsapp: '', cpf: '' })).toEqual({})
		expect(errosDoCorretor({ creci: 'CRECI-PB', whatsapp: '(83) 9', cpf: '529.982' })).toEqual({})
		expect(errosDoCorretor({ creci: '12345#F', whatsapp: '', cpf: '529.982.247-26' })).toEqual({
			creci: 'Use só letras, números, espaço, ponto, hífen e barra.',
			cpf: 'CPF inválido. Confira os números.',
		})
		expect(errosDoCorretor({ creci: '1'.repeat(21), whatsapp: '', cpf: '' })).toEqual({
			creci: 'Use até 20 caracteres no CRECI.',
		})
	})

	/** Alterações de 06/10: o convite leva só nome, e-mail e perfil, em qualquer perfil. */
	it('o corpo do convite leva só nome, e-mail e perfil, aparados', () => {
		expect(corpoDoConvite(CORRETOR)).toEqual({
			nome: 'Ana Souza',
			email: 'ana@dwimoveisjp.com.br',
			papel: 'CORRETOR',
		})
	})

	it('o aceite leva CRECI, WhatsApp e CPF sem máscara', () => {
		expect(dadosParaAceitar(CORRETOR)).toEqual({
			creci: 'CRECI-PB 12345-F',
			whatsapp: '83999124477',
			cpf: '52998224725',
		})
	})
})

/** Task 92 (reunião de 08/10): todo papel informa o WhatsApp no aceite; CRECI e CPF, só o corretor. */
describe('hub · WhatsApp de todo papel no aceite do convite', () => {
	const SO_WHATSAPP = { creci: '', whatsapp: '(83) 9 8888-7777', cpf: '' }

	it('quem não é corretor manda só o WhatsApp, sem máscara', () => {
		expect(dadosDoAceite(false, SO_WHATSAPP)).toEqual({ whatsapp: '83988887777' })
	})

	it('o corretor manda os três', () => {
		expect(dadosDoAceite(true, CORRETOR)).toEqual(dadosParaAceitar(CORRETOR))
	})

	it('completo: o WhatsApp com DDD para todos; CRECI e CPF só para o corretor', () => {
		expect(aceiteCompleto(false, SO_WHATSAPP)).toBe(true)
		expect(aceiteCompleto(false, { ...SO_WHATSAPP, whatsapp: '9 8888-7777' })).toBe(false)
		expect(aceiteCompleto(false, { ...SO_WHATSAPP, whatsapp: '' })).toBe(false)
		expect(aceiteCompleto(true, SO_WHATSAPP)).toBe(false)
		expect(aceiteCompleto(true, CORRETOR)).toBe(true)
	})
})

describe('hub · WhatsApp colado com o +55 (review da #182)', () => {
	it('tira o 55 do país de quem cola o número do WhatsApp', () => {
		expect(mascararWhatsapp('+55 83 99912-4477', '')).toBe('(83) 9 9912-4477')
		expect(mascararWhatsapp('5583999124477', '')).toBe('(83) 9 9912-4477')
		expect(mascararWhatsapp('+55 (83) 3222-1234', '')).toBe('(83) 3222-1234')
	})

	/** O DDD 55 existe (RS): com 10 ou 11 dígitos, o 55 é DDD, e não país. */
	it('não tira o DDD 55', () => {
		expect(mascararWhatsapp('55999124477', '')).toBe('(55) 9 9912-4477')
		expect(mascararWhatsapp('5532221234', '')).toBe('(55) 3222-1234')
	})

	/**
	 * Um dígito a mais no campo cheio com DDD 55 também soma 12 dígitos começando por 55. Isso é
	 * tecla, e não colagem: o campo fica como estava, como a máscara da B14 faz.
	 */
	it('o dígito a mais no campo cheio com DDD 55 não vira troca de DDD', () => {
		expect(mascararWhatsapp('(55) 9 9912-44778', '(55) 9 9912-4477')).toBe('(55) 9 9912-4477')
		expect(mascararWhatsapp('(55) 9 89912-4477', '(55) 9 9912-4477')).toBe('(55) 9 8991-2447')
	})

	it('digitado aos poucos, segue a máscara de sempre', () => {
		expect(mascararWhatsapp('(83) 9991-24477', '(83) 9991-2447')).toBe('(83) 9 9912-4477')
		expect(mascararWhatsapp('55', '5')).toBe('(55')
	})
})

/**
 * A cópia da regra do `CreciSchema` não pode divergir da API: lê a fonte dela
 * (`equipe/objects/DadosDoCorretor.ts`) e compara as duas nos mesmos CRECIs, como o teste do
 * `EMAIL_DA_API` faz com o Zod. Mudou o schema de um lado, este teste quebra.
 */
describe('hub · convite de corretor · CRECI igual ao da API', () => {
	const fonte = readFileSync(
		join(import.meta.dir, '..', '..', '..', 'api', 'src', 'equipe', 'objects', 'DadosDoCorretor.ts'),
		'utf8',
	)
	/** O primeiro grupo de `padrao` em `texto`; sem ele, o erro diz o que o teste não achou na fonte. */
	const extrair = (texto: string, padrao: RegExp, oQue: string): string => {
		const achado = texto.match(padrao)?.[1]
		if (achado === undefined) throw new Error(`DadosDoCorretor.ts da API: não achei ${oQue} (${padrao})`)
		return achado
	}
	const schema = extrair(fonte, /export const CreciSchema = ([\s\S]+?)\n\n/, 'o `CreciSchema`')
	const transformacao = extrair(schema, /\.transform\(valor => (.+)\)\n/, 'o `.transform` do `CreciSchema`')
	const normalizarDaApi = new Function('valor', `return ${transformacao}`) as (valor: string) => string
	const minimo = Number(extrair(schema, /\.min\((\d+)\)/, 'o `.min` do `CreciSchema`'))
	const maximo = Number(extrair(fonte, /export const MAXIMO_DO_CRECI = (\d+)/, 'o `MAXIMO_DO_CRECI`'))
	const regras = [...schema.matchAll(/\.regex\(\/(.+?)\/\)/g)].map(m => new RegExp(m[1] as string))
	const aApiAceita = (valor: string) => {
		const creci = normalizarDaApi(valor)
		return creci.length >= minimo && creci.length <= maximo && regras.every(r => r.test(creci))
	}

	it('a fonte da API tem o que o teste lê, e nada além', () => {
		// Um `.refine`, um `.length` ou outra checagem nova no schema não entra em `aApiAceita`: a
		// cadeia de chamadas tem que ser exatamente esta, e quem a mudar atualiza a cópia no site.
		expect([...schema.matchAll(/\.(\w+)\(/g)].map(m => m[1])).toEqual([
			'string',
			'transform',
			'trim',
			'replace',
			'toUpperCase',
			'pipe',
			'string',
			'min',
			'max',
			'regex',
			'regex',
		])
		expect(schema).toContain('.max(MAXIMO_DO_CRECI)')
		expect(regras).toHaveLength(2)
		expect(MAXIMO_DO_CRECI).toBe(maximo)
	})

	it('as duas regras concordam', () => {
		for (const creci of [
			'1',
			'12',
			'1A',
			'12345-F',
			'CRECI-PB 12345-F',
			' creci-pb   12345-f ',
			'CRECI/PB 12.345-J',
			'12\t34',
			'CRECI-PB',
			'',
			'   ',
			'12345#F',
			'12_345',
			'crécí 123',
			'1'.repeat(MAXIMO_DO_CRECI),
			`  ${'1'.repeat(MAXIMO_DO_CRECI)}  `,
			'1'.repeat(MAXIMO_DO_CRECI + 1),
		]) {
			expect([creci, normalizarCreci(creci)]).toEqual([creci, normalizarDaApi(creci)])
			expect([creci, dadosDoCorretorCompletos({ ...CORRETOR, creci })]).toEqual([creci, aApiAceita(creci)])
		}
	})
})
