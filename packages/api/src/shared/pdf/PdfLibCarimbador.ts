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

function textoDoRodape(marca: Marca): string {
	const data = FORMATADOR_DE_DATA.format(marca.em)
	return `Baixado por ${marca.nome} (${marca.papel}) · ${data} · DW Hub · registro ${marca.registroId}`
}

function desenharRodape(pagina: PDFPage, fonte: PDFFont, marca: Marca): void {
	const texto = textoDoRodape(marca)
	const largura = fonte.widthOfTextAtSize(texto, TAMANHO_DA_FONTE)
	const acima = TAMANHO_DA_FONTE * HELVETICA_ASCENT
	const abaixo = TAMANHO_DA_FONTE * HELVETICA_DESCENT

	// A faixa vai primeiro: o texto é desenhado por cima dela, não o contrário.
	pagina.drawRectangle({
		x: X_DO_RODAPE - RESPIRO_DO_FUNDO,
		y: DISTANCIA_DA_BASE - abaixo - RESPIRO_DO_FUNDO,
		width: largura + RESPIRO_DO_FUNDO * 2,
		height: acima + abaixo + RESPIRO_DO_FUNDO * 2,
		color: COR_DO_FUNDO,
		opacity: OPACIDADE_DO_FUNDO,
	})

	pagina.drawText(texto, {
		x: X_DO_RODAPE,
		y: DISTANCIA_DA_BASE,
		size: TAMANHO_DA_FONTE,
		font: fonte,
		color: CINZA,
	})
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
		const pagina = documento.addPage([largura, altura])
		pagina.drawImage(imagem, { x: 0, y: 0, width: largura, height: altura })
		desenharRodape(pagina, fonte, marca)

		return documento.save()
	}
}
