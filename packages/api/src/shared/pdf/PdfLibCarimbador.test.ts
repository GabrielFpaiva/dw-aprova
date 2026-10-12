import { describe, expect, it } from 'bun:test'
import { inflateSync } from 'node:zlib'
import { erroDe } from '@test/support/erro'
import { PDFArray, PDFDocument, type PDFPage, StandardFonts } from 'pdf-lib'
import { PdfLibCarimbador } from './PdfLibCarimbador'

const MARCA = {
	acao: 'DOWNLOAD' as const,
	nome: 'Rodrigo Caldas',
	papel: 'CORRESPONDENTE',
	em: new Date('2026-09-03T12:51:00Z'),
	registroId: '8f14e45f-ceea-467e-9b83-cf3a2e2f2b2f',
}

/**
 * O texto exato que a tela promete, calculado à mão — e não importado de `PdfLibCarimbador`.
 * Se o rodapé usasse o campo errado, o separador errado, ou não aplicasse o fuso de
 * `America/Fortaleza` (12:51 UTC vira 09:51 em João Pessoa, que não tem horário de verão
 * desde 2019), essa string fixa deixaria de bater e o teste cairia — importar a função do
 * próprio arquivo testado faria um bug nela produzir a mesma resposta errada dos dois lados.
 */
const RODAPE_ESPERADO =
	'Baixado por Rodrigo Caldas (correspondente) · 03/09/2026, 09:51 · DW Hub · registro 8f14e45f-ceea-467e-9b83-cf3a2e2f2b2f'

async function pdfDeUmaPagina(texto: string): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	const pagina = doc.addPage([595, 842])
	const fonte = await doc.embedFont(StandardFonts.Helvetica)
	pagina.drawText(texto, { x: 50, y: 700, size: 12, font: fonte })
	return doc.save()
}

/**
 * O `pdf-lib` guarda o conteúdo de cada página como stream comprimido (FlateDecode) — não dá
 * pra simplesmente procurar o texto nos bytes crus do PDF. Isto infla cada stream de conteúdo
 * da página e devolve o operador PDF como texto, pronto pra procurar dentro.
 */
function streamDaPagina(pagina: PDFPage): string {
	const contents = pagina.node.Contents()
	if (!contents) return ''
	const refs = contents instanceof PDFArray ? contents.asArray() : [contents]

	return refs
		.map(ref => {
			const stream = pagina.doc.context.lookup(ref)
			// biome-ignore lint/suspicious/noExplicitAny: PDFRawStream não tem tipo público exportado para o retorno de lookup
			const bruto = (stream as any).getContents() as Uint8Array
			return inflateSync(Buffer.from(bruto)).toString('latin1')
		})
		.join('\n')
}

/**
 * `pdf-lib` escreve texto no content stream como string hex (`<...> Tj`), codificada byte a
 * byte na WinAnsiEncoding da fonte padrão — que, na faixa usada aqui (ASCII e o "·" do
 * rodapé), coincide com Latin-1. Decodificar cada string hex e concatenar reconstrói o texto
 * exatamente como foi desenhado.
 */
function textoVisivelDaPagina(pagina: PDFPage): string {
	const stream = streamDaPagina(pagina)
	const hexStrings = [...stream.matchAll(/<([0-9A-Fa-f]+)>/g)].map(m => m[1] ?? '')
	return hexStrings.map(hex => Buffer.from(hex, 'hex').toString('latin1')).join('')
}

/**
 * A faixa de fundo é um retângulo branco translúcido: translucidez em PDF sempre passa por
 * um `ExtGState` (`/GS... gs`), e nada mais que desenhamos usa opacidade — só a faixa. Ver o
 * operador é evidência de que ela foi desenhada, sem precisar decodificar geometria.
 */
function temFaixaDeFundo(pagina: PDFPage): boolean {
	return /\/GS[\w-]*\s+gs/.test(streamDaPagina(pagina))
}

/** 1x1 PNG transparente, o menor arquivo de imagem válido que existe. */
const PNG_1X1 = Uint8Array.from(
	atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
	c => c.charCodeAt(0),
)

/** 1x1 JPEG, para o teste do apelido `image/jpg` que navegador de celular manda. */
const JPEG_1X1 = Uint8Array.from(
	atob(
		'/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=',
	),
	c => c.charCodeAt(0),
)

describe('PdfLibCarimbador', () => {
	it('carimba o PDF sem destruir o que já estava nele', async () => {
		const original = await pdfDeUmaPagina('Comprovante de residência')
		const carimbado = await new PdfLibCarimbador().carimbar(original, 'application/pdf', MARCA)

		const lido = await PDFDocument.load(carimbado)
		expect(lido.getPageCount()).toBe(1)
		expect(carimbado.byteLength).toBeGreaterThan(original.byteLength)
		expect(textoVisivelDaPagina(lido.getPages()[0] as PDFPage)).toContain(RODAPE_ESPERADO)
	})

	/** Task 34 (Gabriel, 12/10): o PDF aberto no Hub também sai carimbado, com o verbo da abertura. */
	it('a marca da abertura diz "Aberto por", com o mesmo resto do download', async () => {
		const carimbado = await new PdfLibCarimbador().carimbar(await pdfDeUmaPagina('x'), 'application/pdf', {
			...MARCA,
			acao: 'ABERTURA',
		})
		const lido = await PDFDocument.load(carimbado)
		expect(textoVisivelDaPagina(lido.getPages()[0] as PDFPage)).toContain(
			'Aberto por Rodrigo Caldas (correspondente) · 03/09/2026, 09:51 · DW Hub · registro 8f14e45f-ceea-467e-9b83-cf3a2e2f2b2f',
		)
	})

	/** Task 34: o papel sai por extenso e sem gênero fixo; o que não é papel do Hub sai como veio. */
	it('o papel por extenso: corretor, correspondente, Gerente; o rótulo livre (a cópia do titular) fica', async () => {
		const rodape = async (papel: string) => {
			const carimbado = await new PdfLibCarimbador().carimbar(await pdfDeUmaPagina('x'), 'application/pdf', {
				...MARCA,
				papel,
			})
			return textoVisivelDaPagina((await PDFDocument.load(carimbado)).getPages()[0] as PDFPage)
		}
		expect(await rodape('CORRETOR')).toContain('Rodrigo Caldas (corretor)')
		expect(await rodape('GERENTE')).toContain('Rodrigo Caldas (Gerente)')
		expect(await rodape('Pedido do titular')).toContain('Rodrigo Caldas (Pedido do titular)')
	})

	it('carimba todas as páginas, não só a primeira, com o texto certo em cada uma', async () => {
		const doc = await PDFDocument.create()
		doc.addPage([595, 842])
		doc.addPage([595, 842])
		const carimbado = await new PdfLibCarimbador().carimbar(await doc.save(), 'application/pdf', MARCA)

		const paginas = (await PDFDocument.load(carimbado)).getPages()
		expect(paginas).toHaveLength(2)
		for (const pagina of paginas) {
			expect(textoVisivelDaPagina(pagina)).toContain(RODAPE_ESPERADO)
		}
	})

	/**
	 * Foto de documento tirada no celular é o arquivo mais comum vindo do WhatsApp. Deixá-la
	 * sair crua abriria o buraco exatamente onde ele mais acontece — e o correspondente manda
	 * PDF à Caixa de qualquer jeito.
	 */
	it('imagem vira PDF de uma página, carimbada com o texto do rodapé e a faixa de fundo', async () => {
		const carimbado = await new PdfLibCarimbador().carimbar(PNG_1X1, 'image/png', MARCA)

		const lido = await PDFDocument.load(carimbado)
		const pagina = lido.getPages()[0] as PDFPage
		expect(lido.getPageCount()).toBe(1)
		expect(textoVisivelDaPagina(pagina)).toContain(RODAPE_ESPERADO)
		expect(temFaixaDeFundo(pagina)).toBe(true)
	})

	/**
	 * `image/jpg` não é o MIME type correto — mas navegador de celular e cliente de upload
	 * antigo mandam assim, e recusar no download um tipo que já foi aceito no upload pareceria
	 * arquivo corrompido para o correspondente.
	 */
	it('trata image/jpg como apelido de image/jpeg em vez de recusar', async () => {
		const carimbado = await new PdfLibCarimbador().carimbar(JPEG_1X1, 'image/jpg', MARCA)

		const lido = await PDFDocument.load(carimbado)
		expect(lido.getPageCount()).toBe(1)
	})

	it('o rodapé inteiro fica dentro da página com nome longo e página estreita', async () => {
		const fonte = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica)
		const marca = { ...MARCA, nome: 'W'.repeat(120) }
		const original = await PDFDocument.create()
		original.addPage([120, 80])
		for (const [bytes, tipo] of [
			[await original.save(), 'application/pdf'],
			[PNG_1X1, 'image/png'],
		] as const) {
			const resultado = await new PdfLibCarimbador().carimbar(bytes, tipo, marca)
			const pagina = (await PDFDocument.load(resultado)).getPages()[0] as PDFPage
			const crop = pagina.getCropBox()
			const stream = streamDaPagina(pagina)
			const textos = [...stream.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([A-Fa-f0-9]+)> Tj/g)]
			expect(textos.length).toBeGreaterThan(0)
			for (const texto of textos) {
				const x = Number(texto[1])
				const y = Number(texto[2])
				const linha = Buffer.from(texto[3] ?? '', 'hex').toString('latin1')
				expect(x).toBeGreaterThanOrEqual(crop.x)
				expect(x + fonte.widthOfTextAtSize(linha, 8)).toBeLessThanOrEqual(crop.x + crop.width)
				expect(y - 2).toBeGreaterThanOrEqual(crop.y)
				expect(y + 8).toBeLessThanOrEqual(crop.y + crop.height)
			}
			expect(textoVisivelDaPagina(pagina)).toContain(marca.registroId)
			expect(textoVisivelDaPagina(pagina)).toContain(marca.nome)
		}
	})

	/**
	 * Review da #249: a Helvetica padrão só codifica o WinAnsi, e o convite aceita qualquer nome. "Łukasz",
	 * um emoji ou um nome em chinês lançavam `WinAnsi cannot encode` e a pessoa não via PDF nenhum (nem
	 * abria nem baixava). O que a fonte não desenha vira "?"; acento que ela tem, ou que se decompõe numa
	 * letra que ela tem, fica.
	 */
	it('nome fora do que a fonte desenha carimba assim mesmo, com "?" no lugar do que ela não tem', async () => {
		const casos: [string, string][] = [
			['João Ação', 'João Ação'],
			['Łukasz', '?ukasz'],
			['Ana 😀', 'Ana ?'],
			['李雷', '??'],
			// acento combinado (NFD) volta a ser a letra acentuada que a fonte tem
			['Jose\u0301', 'José'],
			// letra com acento que o WinAnsi não tem perde só o acento
			['Đorđe Ăna', '?or?e Ana'],
		]
		for (const [nome, desenhado] of casos) {
			for (const contentType of ['application/pdf', 'image/png'] as const) {
				const bytes = contentType === 'image/png' ? PNG_1X1 : await pdfDeUmaPagina('x')
				const carimbado = await new PdfLibCarimbador().carimbar(bytes, contentType, { ...MARCA, nome })
				const lido = await PDFDocument.load(carimbado)
				expect(textoVisivelDaPagina(lido.getPages()[0] as PDFPage)).toContain(
					`Baixado por ${desenhado} (correspondente)`,
				)
			}
		}
	})

	it('recusa o que não sabe carimbar em vez de devolver o arquivo cru', async () => {
		const promessa = new PdfLibCarimbador().carimbar(PNG_1X1, 'application/zip', MARCA)
		expect(await erroDe(promessa)).toBeInstanceOf(Error)
	})
})
