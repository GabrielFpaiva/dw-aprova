"""Gera as logos da DW (horizontal e vertical; IMÓVEIS e APROVA; para fundo escuro e claro).

Rodar da raiz: python3 design/marca/gerar.py
O símbolo é o vetor do kit da marca no Drive (design/marca/dw-07-monograma-cores.svg), desenhado pelo
rsvg-convert (brew install librsvg); o texto usa a Avenir Next do macOS.
"""

import io
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parents[2]
SIMBOLO = RAIZ / 'design/marca/dw-07-monograma-cores.svg'
SAIDA = RAIZ / 'packages/site/public/brand'
FONTE = '/System/Library/Fonts/Avenir Next.ttc'
REGULAR, MEDIUM = 7, 5

NAVY = (3, 29, 62)
BRANCO = (255, 255, 255)
VERDE = (122, 182, 49)
CINZA_CLARO = (205, 214, 226)
CINZA_ESCURO = (70, 86, 110)

SLOGAN = 'SUA CASA. SUA VIDA.'
CRECI = 'CRECI 2067 J'


def simbolo(altura: int, fundo_escuro: bool) -> Image.Image:
	"""O DW com o D (e as janelas) em branco no fundo escuro e em navy no claro; o W sempre verde."""
	png = subprocess.run(['rsvg-convert', '-h', str(altura), str(SIMBOLO)], capture_output=True, check=True).stdout
	im = Image.open(io.BytesIO(png)).convert('RGBA')
	if fundo_escuro:
		px = im.load()
		for y in range(im.height):
			for x in range(im.width):
				r, g, b, a = px[x, y]
				if a and not g > r + 30:  # o que não é o verde do W é o navy do D
					px[x, y] = (*BRANCO, a)
	return im


def fonte(tamanho: int, face: int = REGULAR) -> ImageFont.FreeTypeFont:
	return ImageFont.truetype(FONTE, tamanho, index=face)


def largura_espacada(texto: str, f: ImageFont.FreeTypeFont, espaco: float) -> float:
	return sum(f.getlength(c) for c in texto) + espaco * (len(texto) - 1)


def escrever(d: ImageDraw.ImageDraw, x: float, y: float, texto: str, f, espaco: float, cor) -> None:
	"""Texto com espaçamento entre letras; (x, y) é o canto de cima da caixa de maiúsculas."""
	topo = f.getbbox('I')[1]
	for c in texto:
		d.text((x, y - topo), c, font=f, fill=cor)
		x += f.getlength(c) + espaco


def bloco_de_texto(palavra: str, alt: int, fundo_escuro: bool, alinhar: str) -> Image.Image:
	"""A palavra grande, o slogan entre dois traços verdes e o CRECI à direita, embaixo."""
	cor = BRANCO if fundo_escuro else NAVY
	secundaria = CINZA_CLARO if fundo_escuro else CINZA_ESCURO
	f1, f2, f3 = fonte(alt), fonte(round(alt * 0.30), MEDIUM), fonte(round(alt * 0.22), MEDIUM)
	e1, e2, e3 = alt * 0.04, alt * 0.03, alt * 0.02
	caps1 = f1.getbbox('I')[3] - f1.getbbox('I')[1]
	caps2 = f2.getbbox('I')[3] - f2.getbbox('I')[1]
	caps3 = f3.getbbox('I')[3] - f3.getbbox('I')[1]
	w1 = largura_espacada(palavra, f1, e1)
	w2 = largura_espacada(SLOGAN, f2, e2)
	w3 = largura_espacada(CRECI, f3, e3)
	traco_min = alt * 0.35
	vao = alt * 0.12
	largura = max(w1, w2 + 2 * (traco_min + vao))
	traco = (largura - w2 - 2 * vao) / 2
	# o acento do Ó passa da caixa de maiúsculas: folga em cima
	folga = round(alt * 0.28)
	y2 = folga + caps1 + alt * 0.22
	y3 = y2 + caps2 + alt * 0.14
	im = Image.new('RGBA', (round(largura) + 2, round(y3 + caps3) + 4), (0, 0, 0, 0))
	d = ImageDraw.Draw(im)
	escrever(d, (largura - w1) / 2, folga, palavra, f1, e1, cor)
	ys = y2 + caps2 / 2
	esp = max(2, round(alt * 0.025))
	d.rectangle((0, ys - esp / 2, traco, ys + esp / 2), fill=VERDE)
	escrever(d, traco + vao, y2, SLOGAN, f2, e2, cor)
	d.rectangle((largura - traco, ys - esp / 2, largura, ys + esp / 2), fill=VERDE)
	x3 = largura - w3 if alinhar == 'direita' else (largura - w3) / 2
	escrever(d, x3, y3, CRECI, f3, e3, secundaria)
	return im


def horizontal(palavra: str, fundo_escuro: bool) -> Image.Image:
	alt_simbolo = 360
	s = simbolo(alt_simbolo, fundo_escuro)
	t = bloco_de_texto(palavra, 170, fundo_escuro, 'direita')
	vao = 40
	altura = max(s.height, t.height)
	im = Image.new('RGBA', (s.width + vao + t.width, altura), (0, 0, 0, 0))
	im.alpha_composite(s, (0, (altura - s.height) // 2))
	im.alpha_composite(t, (s.width + vao, (altura - t.height) // 2))
	return im


def vertical(palavra: str, fundo_escuro: bool) -> Image.Image:
	s = simbolo(420, fundo_escuro)
	t = bloco_de_texto(palavra, 150, fundo_escuro, 'centro')
	vao = 10
	largura = max(s.width, t.width)
	im = Image.new('RGBA', (largura, s.height + vao + t.height), (0, 0, 0, 0))
	im.alpha_composite(s, ((largura - s.width) // 2, 0))
	im.alpha_composite(t, ((largura - t.width) // 2, s.height + vao))
	return im


def aparar(im: Image.Image, margem: int = 16) -> Image.Image:
	x0, y0, x1, y1 = im.getbbox()
	out = Image.new('RGBA', (x1 - x0 + 2 * margem, y1 - y0 + 2 * margem), (0, 0, 0, 0))
	out.alpha_composite(im.crop((x0, y0, x1, y1)), (margem, margem))
	return out


if __name__ == '__main__':
	for marca, palavra in (('dw-imoveis', 'IMÓVEIS'), ('dw-aprova', 'APROVA')):
		for nome, montar in (('horizontal', horizontal), ('vertical', vertical)):
			for sufixo, escuro in (('branco', True), ('cores', False)):
				caminho = SAIDA / f'{marca}-{nome}-{sufixo}.png'
				aparar(montar(palavra, escuro)).save(caminho, optimize=True)
				print(caminho.relative_to(RAIZ))
