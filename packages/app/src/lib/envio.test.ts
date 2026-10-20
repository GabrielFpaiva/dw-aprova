import { describe, expect, it } from 'bun:test'
import { ErroDaApi, ErroDeRede } from '../api/erros'
import { ErroDoEnvio, enviarArquivo, type FuncoesDeEnvio, mensagemDoEnvio } from './envio'

const pdf = () =>
	new File([new TextEncoder().encode('%PDF-1.4\n%%EOF')], 'Contracheque Março.pdf', {
		type: 'application/pdf',
	})
const foto = () => new File([new Uint8Array(5000)], 'IMG_0001.HEIC', { type: 'image/heic' })
const MB = 1024 * 1024

const funcoes = (passos: string[] = []): FuncoesDeEnvio => ({
	iniciar: async a => {
		passos.push(`iniciar ${a.nomeArquivo} ${a.contentType} ${a.tamanhoBytes}`)
		return { documentoId: 'd1', uploadUrl: 'https://storage/x' }
	},
	confirmar: async id => void passos.push(`confirmar ${id}`),
})

describe('enviar um arquivo pela URL assinada (frente 4, a 31 reusa)', () => {
	it('PDF vai como veio: inicia, sobe e confirma, nessa ordem', async () => {
		const passos: string[] = []
		const r = await enviarArquivo(pdf(), {
			...funcoes(passos),
			subir: async (url, corpo, tipo) => {
				passos.push(`subir ${url} ${tipo} ${corpo.size}`)
				return true
			},
		})
		expect(r).toEqual({ documentoId: 'd1' })
		expect(passos).toEqual([
			'iniciar Contracheque-Marco.pdf application/pdf 14',
			'subir https://storage/x application/pdf 14',
			'confirmar d1',
		])
	})

	it('foto (até HEIC) é reduzida e vai como JPEG, com a extensão do tipo enviado', async () => {
		const passos: string[] = []
		await enviarArquivo(foto(), {
			...funcoes(passos),
			reduzir: async () => new Blob([new Uint8Array(1200)], { type: 'image/jpeg' }),
			subir: async () => true,
		})
		expect(passos[0]).toBe('iniciar IMG_0001.jpg image/jpeg 1200')
	})

	it('o nome sem nada aproveitável vira "documento"', async () => {
		const passos: string[] = []
		await enviarArquivo(new File(['%PDF'], '★ ☆.pdf', { type: 'application/pdf' }), {
			...funcoes(passos),
			subir: async () => true,
		})
		expect(passos[0]).toStartWith('iniciar documento.pdf ')
	})

	it('tipo que não é imagem nem PDF: TIPO_DE_ARQUIVO, sem ir à API', async () => {
		const passos: string[] = []
		const erro = await enviarArquivo(new File(['x'], 'a.docx', { type: 'application/msword' }), {
			...funcoes(passos),
			subir: async () => true,
		}).catch(e => e)
		expect(erro).toBeInstanceOf(ErroDoEnvio)
		expect((erro as ErroDoEnvio).codigo).toBe('TIPO_DE_ARQUIVO')
		expect(passos).toEqual([])
	})

	it('PDF sem o tipo (o navegador ou o provedor do Android não sabe): pela extensão ou pela assinatura', async () => {
		for (const arquivo of [
			new File([new TextEncoder().encode('%PDF-1.7 ...')], 'extrato.pdf', { type: '' }),
			new File([new TextEncoder().encode('%PDF-1.4 ...')], 'documento', { type: '' }),
			new File([new TextEncoder().encode('%PDF-1.4 ...')], 'documento', { type: 'application/octet-stream' }),
		]) {
			const passos: string[] = []
			await enviarArquivo(arquivo, { ...funcoes(passos), subir: async () => true })
			expect(passos[0]).toContain(' application/pdf ')
		}
	})

	it('sem o tipo e sem cara de PDF nem de foto: TIPO_DE_ARQUIVO, sem ir à API', async () => {
		const passos: string[] = []
		const erro = await enviarArquivo(new File(['texto'], 'notas', { type: '' }), {
			...funcoes(passos),
			subir: async () => true,
		}).catch(e => e)
		expect((erro as ErroDoEnvio).codigo).toBe('TIPO_DE_ARQUIVO')
		expect(passos).toEqual([])
	})

	it('foto sem o tipo, pela extensão, vai pela redução', async () => {
		const passos: string[] = []
		await enviarArquivo(new File([new Uint8Array(10)], 'IMG_0002.JPG', { type: '' }), {
			...funcoes(passos),
			reduzir: async () => new Blob([new Uint8Array(300)], { type: 'image/jpeg' }),
			subir: async () => true,
		})
		expect(passos[0]).toBe('iniciar IMG_0002.jpg image/jpeg 300')
	})

	it('arquivo vazio: ARQUIVO_VAZIO, sem ir à API (a API recusaria com "confira os dados")', async () => {
		const passos: string[] = []
		const erro = await enviarArquivo(new File([], 'vazio.pdf', { type: 'application/pdf' }), {
			...funcoes(passos),
			subir: async () => true,
		}).catch(e => e)
		expect((erro as ErroDoEnvio).codigo).toBe('ARQUIVO_VAZIO')
		expect(passos).toEqual([])
	})

	it('acima do limite vigente (o que a API diz): ARQUIVO_GRANDE, sem ir à API (I3)', async () => {
		const passos: string[] = []
		const grande = new File([new Uint8Array(2 * MB)], 'extrato.pdf', { type: 'application/pdf' })
		const erro = await enviarArquivo(grande, {
			...funcoes(passos),
			subir: async () => true,
			limiteMb: 1,
		}).catch(e => e)
		expect((erro as ErroDoEnvio).codigo).toBe('ARQUIVO_GRANDE')
		expect(passos).toEqual([])
		// a foto conta depois de reduzida
		await enviarArquivo(foto(), {
			...funcoes(passos),
			reduzir: async () => new Blob([new Uint8Array(1200)], { type: 'image/jpeg' }),
			subir: async () => true,
			limiteMb: 1,
		})
		expect(passos.at(-1)).toBe('confirmar d1')
	})

	/**
	 * Revisão do plano, J4 (anexo B, item 26 do Hub): o reenvio do mesmo arquivo retoma o mesmo documento, e a URL
	 * assinada nova não sobrescreve o objeto que já subiu. O PUT recusado não é o fim: confirma assim mesmo, e quem
	 * decide é a API, que olha o storage.
	 */
	it('o PUT recusado não é o fim: confirma assim mesmo, e a API decide', async () => {
		const passos: string[] = []
		const r = await enviarArquivo(pdf(), { ...funcoes(passos), subir: async () => false })
		expect(r).toEqual({ documentoId: 'd1' })
		expect(passos.at(-1)).toBe('confirmar d1')
	})

	it('o arquivo que não chegou: a recusa da confirmação sobe como veio', async () => {
		const erro = await enviarArquivo(pdf(), {
			iniciar: async () => ({ documentoId: 'd1', uploadUrl: 'u' }),
			subir: async () => false,
			confirmar: async () => {
				throw new ErroDaApi(409, 'DOCUMENTO_NAO_ENVIADO')
			},
		}).catch(e => e)
		expect((erro as ErroDaApi).codigo).toBe('DOCUMENTO_NAO_ENVIADO')
	})
})

describe('o texto do erro do envio, por código (I4)', () => {
	it('o que a tela barra antes da API', () => {
		expect(mensagemDoEnvio(new ErroDoEnvio('TIPO_DE_ARQUIVO'))).toBe('Envie uma foto ou um PDF.')
		expect(mensagemDoEnvio(new ErroDoEnvio('ARQUIVO_GRANDE'), 10)).toBe(
			'O arquivo passa do limite de 10 MB. Envie um menor.',
		)
		expect(mensagemDoEnvio(new ErroDoEnvio('ARQUIVO_VAZIO'))).toBe('Esse arquivo está vazio. Envie outro.')
		expect(mensagemDoEnvio(new ErroDoEnvio('IMAGEM_ILEGIVEL'))).toBe(
			'Não conseguimos abrir essa foto. Tire outra ou envie um PDF.',
		)
	})

	it('o limite da recusa da API vale sobre o que a tela sabia, e sem número fica sem número (I3)', () => {
		expect(mensagemDoEnvio(new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE', { limiteMb: '5' }), 10)).toBe(
			'O arquivo passa do limite de 5 MB. Envie um menor.',
		)
		expect(mensagemDoEnvio(new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE'))).toBe(
			'O arquivo passa do limite de tamanho. Envie um menor.',
		)
	})

	it('as recusas da API que tentar de novo não resolve têm texto próprio', () => {
		expect(mensagemDoEnvio(new ErroDaApi(409, 'DOCUMENTO_NAO_ENVIADO'))).toBe(
			'O arquivo não chegou. Confira a internet e tente de novo.',
		)
		expect(mensagemDoEnvio(new ErroDaApi(422, 'ARQUIVO_DO_DOCUMENTO_INVALIDO'))).toBe(
			'Envie uma foto ou um PDF.',
		)
	})

	it('o resto segue o mapa do app (sessão, rede, genérica)', () => {
		expect(mensagemDoEnvio(new ErroDeRede())).toBe('Sem conexão. Confira a internet e tente de novo.')
		expect(mensagemDoEnvio(new ErroDaApi(500, 'QUALQUER'))).toBe('Não foi possível agora. Tente de novo.')
	})
})
