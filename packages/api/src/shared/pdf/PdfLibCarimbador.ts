import type { StorageErrors } from '@shared/storage/StorageErrors'
import { BaseError } from '@shared/types/BaseError'
import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from 'pdf-lib'
import { injectable } from 'tsyringe-neo'
import { Carimbador, type Marca } from './Carimbador'

/** Folha A4 em pontos — o teto de tamanho de página para a foto de celular que chega grande demais. */
const A4_LARGURA = 595
const A4_ALTURA = 842

const TAMANHO_DA_FONTE = 8
const DISTANCIA_DA_BASE = 24
const X_DO_RODAPE = 10
const CINZA = rgb(0.45, 0.45, 0.45)

/**
 * Faixa clara e translúcida atrás do texto, para o carimbo continuar legível em cima do que
 * é mais comum chegar por WhatsApp: foto de celular escura, cheia ou rente à borda de baixo.
 * Texto cinza sem nada atrás nessa borda seria um carimbo que existe no PDF mas some no olho
 * — a mesma mentira que recusar o tipo não carimbável evita do outro lado.
 */
const COR_DO_FUNDO = rgb(1, 1, 1)
const OPACIDADE_DO_FUNDO = 0.7
const RESPIRO_DO_FUNDO = 3

/** Métricas AFM da Helvetica (ascent/descent como fração do tamanho da fonte) — única fonte usada aqui. */
const HELVETICA_ASCENT = 0.718
const HELVETICA_DESCENT = 0.207

/** DW Imóveis opera em João Pessoa; sem horário de verão desde 2019, é um offset estável. */
const FUSO_DO_NEGOCIO = 'America/Fortaleza'

const FORMATADOR_DE_DATA = new Intl.DateTimeFormat('pt-BR', {
	timeZone: FUSO_DO_NEGOCIO,
	dateStyle: 'short',
	timeStyle: 'short',
})

/**
 * O papel por extenso e sem gênero fixo, como sai para fora (task 34, decidido em 12/10). O que não é papel
 * do Hub (o rótulo da cópia do titular) sai como veio.
 */
const PAPEL_POR_EXTENSO: Readonly<Record<string, string>> = {
	CORRETOR: 'corretor',
	CORRESPONDENTE: 'correspondente',
	GERENTE: 'Gerente',
	FINANCEIRO: 'financeiro',
	CLIENTE: 'cliente',
}

function textoDoRodape(marca: Marca): string {
	const data = FORMATADOR_DE_DATA.format(marca.em)
	const verbo = marca.acao === 'ABERTURA' ? 'Aberto' : 'Baixado'
	const papel = PAPEL_POR_EXTENSO[marca.papel] ?? marca.papel
	return `${verbo} por ${marca.nome} (${papel}) · ${data} · DW Hub · registro ${marca.registroId}`
}

/**
 * O texto que a fonte consegue desenhar. A Helvetica padrão só codifica o WinAnsi, e o nome de quem abre
 * ou baixa é livre (o convite aceita qualquer texto): "Łukasz", um emoji ou um nome em chinês lançavam
 * `WinAnsi cannot encode`, e a pessoa ficava sem ver PDF nenhum (review da #249). Acento combinado volta a
 * ser a letra acentuada (NFC); a letra com um acento que a fonte não tem perde só o acento (NFKD); o resto
 * vira "?", que diz que ali havia uma letra. A marca continua apontando o registro, que tem o nome inteiro.
 */
function desenhavel(texto: string, fonte: PDFFont): string {
	const temNaFonte = new Set(fonte.getCharacterSet())
	const tem = (c: string) => temNaFonte.has(c.codePointAt(0) as number)
	let saida = ''
	for (const caractere of texto.normalize('NFC')) {
		if (tem(caractere)) {
			saida += caractere
			continue
		}
		const decomposto = caractere.normalize('NFKD')
		const semMarca = decomposto.replace(/\p{M}/gu, '')
		// marca combinante solta, sem letra antes: some
		if (!semMarca) continue
		const base = [...semMarca]
		saida += base.every(tem) ? base.join('') : '?'
	}
	return saida
}

/** Divide também palavras longas; nomes e UUIDs nunca ultrapassam a área visível. */
function linhasDoRodape(texto: string, fonte: PDFFont, largura: number): string[] {
	const linhas: string[] = []
	let linha = ''
	for (const caractere of texto) {
		if (linha && fonte.widthOfTextAtSize(linha + caractere, TAMANHO_DA_FONTE) > largura) {
			const espaco = linha.lastIndexOf(' ')
			if (espaco >= 0) {
				linhas.push(linha.slice(0, espaco + 1))
				linha = linha.slice(espaco + 1)
				if (fonte.widthOfTextAtSize(linha + caractere, TAMANHO_DA_FONTE) > largura) {
					linhas.push(linha)
					linha = ''
				}
			} else {
				linhas.push(linha)
				linha = ''
			}
		}
		linha += caractere
	}
	if (linha) linhas.push(linha)
	return linhas
}

function desenharRodape(pagina: PDFPage, fonte: PDFFont, marca: Marca): void {
	const crop = pagina.getCropBox()
	const largura = Math.max(crop.width, 200)
	const linhas = linhasDoRodape(desenhavel(textoDoRodape(marca), fonte), fonte, largura - X_DO_RODAPE * 2)
	const entrelinha = 11
	const altura = Math.max(crop.height, DISTANCIA_DA_BASE + linhas.length * entrelinha + 10)
	// PDFs minúsculos ganham espaço visível. O conteúdo original mantém suas coordenadas.
	if (largura !== crop.width || altura !== crop.height) {
		const media = pagina.getMediaBox()
		const x = Math.min(media.x, crop.x)
		const y = Math.min(media.y, crop.y)
		pagina.setMediaBox(
			x,
			y,
			Math.max(media.x + media.width, crop.x + largura) - x,
			Math.max(media.y + media.height, crop.y + altura) - y,
		)
		pagina.setCropBox(crop.x, crop.y, largura, altura)
	}
	const acima = TAMANHO_DA_FONTE * HELVETICA_ASCENT
	const abaixo = TAMANHO_DA_FONTE * HELVETICA_DESCENT
	pagina.drawRectangle({
		x: crop.x + X_DO_RODAPE - RESPIRO_DO_FUNDO,
		y: crop.y + DISTANCIA_DA_BASE - abaixo - RESPIRO_DO_FUNDO,
		width: largura - X_DO_RODAPE * 2 + RESPIRO_DO_FUNDO * 2,
		height: (linhas.length - 1) * entrelinha + acima + abaixo + RESPIRO_DO_FUNDO * 2,
		color: COR_DO_FUNDO,
		opacity: OPACIDADE_DO_FUNDO,
	})
	for (const [indice, linha] of linhas.entries()) {
		pagina.drawText(linha, {
			x: crop.x + X_DO_RODAPE,
			y: crop.y + DISTANCIA_DA_BASE + (linhas.length - indice - 1) * entrelinha,
			size: TAMANHO_DA_FONTE,
			font: fonte,
			color: CINZA,
		})
	}
}

/** Encolhe para caber no teto de A4, nunca amplia — foto pequena continua do tamanho que chegou. */
function dimensoesDaPagina(
	larguraOriginal: number,
	alturaOriginal: number,
): { largura: number; altura: number } {
	const fator = Math.min(1, A4_LARGURA / larguraOriginal, A4_ALTURA / alturaOriginal)
	return { largura: larguraOriginal * fator, altura: alturaOriginal * fator }
}

/**
 * Carimba com `pdf-lib`: PDF ganha o rodapé em cada página; imagem vira PDF de uma página só,
 * carimbada do mesmo jeito.
 *
 * Tipo que não sabemos carimbar não passa em branco — recusar é o que impede a tela de
 * prometer um carimbo que não existe.
 */
@injectable()
export class PdfLibCarimbador extends Carimbador {
	async carimbar(bytes: Uint8Array, contentType: string, marca: Marca): Promise<Uint8Array> {
		if (contentType === 'application/pdf') return this.carimbarPdf(bytes, marca)
		if (contentType === 'image/png') return this.carimbarImagem(bytes, 'image/png', marca)
		// `image/jpg` não é o MIME type correto, mas navegador de celular e cliente de upload
		// antigo mandam assim. É o formato mais comum vindo de foto de documento por WhatsApp —
		// recusar aqui, depois de já ter sido aceito no upload, pareceria arquivo corrompido.
		if (contentType === 'image/jpeg' || contentType === 'image/jpg') {
			return this.carimbarImagem(bytes, 'image/jpeg', marca)
		}

		throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
			motivo: 'tipo não carimbável',
			contentType,
		})
	}

	private async carimbarPdf(bytes: Uint8Array, marca: Marca): Promise<Uint8Array> {
		const documento = await PDFDocument.load(bytes)
		const fonte = await documento.embedFont(StandardFonts.Helvetica)

		for (const pagina of documento.getPages()) {
			desenharRodape(pagina, fonte, marca)
		}

		return documento.save()
	}

	private async carimbarImagem(
		bytes: Uint8Array,
		contentType: 'image/png' | 'image/jpeg',
		marca: Marca,
	): Promise<Uint8Array> {
		const documento = await PDFDocument.create()
		const imagem =
			contentType === 'image/png' ? await documento.embedPng(bytes) : await documento.embedJpg(bytes)
		const fonte = await documento.embedFont(StandardFonts.Helvetica)

		const { largura, altura } = dimensoesDaPagina(imagem.width, imagem.height)
		const pagina = documento.addPage([A4_LARGURA, A4_ALTURA])
		pagina.drawImage(imagem, {
			x: (A4_LARGURA - largura) / 2,
			y: (A4_ALTURA - altura) / 2,
			width: largura,
			height: altura,
		})
		desenharRodape(pagina, fonte, marca)

		return documento.save()
	}
}
