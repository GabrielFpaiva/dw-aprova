"""Gera os ícones e as telas de carregamento do app DW Aprova (web, Android e iPhone).

Rodar da raiz: python3 design/marca/icones.py
O desenho é o DW sobre o navy com a faixa verde APROVA. O símbolo, a fonte e as cores vêm do gerar.py.
"""

from math import hypot

from gerar import BRANCO, NAVY, RAIZ, escrever, fonte, largura_espacada, simbolo
from PIL import Image, ImageDraw

APP = RAIZ / 'packages/app'
RES = APP / 'android/app/src/main/res'
IOS = APP / 'ios/App/App/Assets.xcassets'
BOLD = 0
BEGE = (244, 241, 236)  # o fundo da tela de abertura do app
FAIXA = ((94, 163, 52), (63, 143, 55))
RAIO = 0.14


def desenho(lado: int, visivel: float = 1, redondo: bool = False, fundo: bool = True) -> Image.Image:
	"""O ícone sem cantos. `visivel` é a parte do lado que a máscara do sistema deixa à vista, no centro;
	`redondo` encolhe e sobe o desenho para caber num círculo; sem `fundo`, só a faixa e o desenho."""
	v = lado * visivel
	topo = (lado - v) / 2
	larg_simbolo, centro_simbolo, y_faixa, alt_texto, centro_texto = (
		(0.62, 0.41, 0.645, 0.125, 0.745) if redondo else (0.78, 0.385, 0.75, 0.161, 0.875)
	)
	im = Image.new('RGBA', (lado, lado), (*NAVY, 255) if fundo else (0, 0, 0, 0))
	d = ImageDraw.Draw(im)
	y0 = round(topo + y_faixa * v)
	fim = topo + v
	for y in range(y0, lado):
		t = min(1, (y - y0) / (fim - y0))
		d.line((0, y, lado, y), fill=(*(round(a + (b - a) * t) for a, b in zip(*FAIXA)), 255))
	s = simbolo(round(larg_simbolo * v * 467 / 818), True)  # a proporção do viewBox do SVG
	im.alpha_composite(s, ((lado - s.width) // 2, round(topo + centro_simbolo * v - s.height / 2)))
	f = fonte(round(alt_texto * v), BOLD)
	espaco = 0.012 * v
	largura = largura_espacada('APROVA', f, espaco)
	caixa = f.getbbox('I')
	altura = caixa[3] - caixa[1]
	y_texto = topo + centro_texto * v - altura / 2
	escrever(d, (lado - largura) / 2, y_texto, 'APROVA', f, espaco, BRANCO)
	if redondo:
		# a área segura do Android: um círculo de 66 dp nos 72 dp visíveis. O canto do D é o ponto mais longe.
		seguro = v * 66 / 72 / 2
		longe = max(
			hypot(largura / 2, y_texto + altura - lado / 2),
			hypot(s.width / 2, topo + centro_simbolo * v - s.height / 2 - lado / 2),
		)
		assert longe <= seguro, f'o desenho passa da área segura: {longe:.0f} > {seguro:.0f}'
	return im


def reduzir(im: Image.Image, lado: int) -> Image.Image:
	return im.resize((lado, lado), Image.LANCZOS)


def cortar(im: Image.Image, raio: float) -> Image.Image:
	"""Cantos arredondados; `raio` 0.5 é o círculo. A máscara sai 4x maior para a borda ficar lisa."""
	n = im.width * 4
	mascara = Image.new('L', (n, n), 0)
	ImageDraw.Draw(mascara).rounded_rectangle((0, 0, n - 1, n - 1), n * raio, fill=255)
	im = im.copy()
	im.putalpha(mascara.resize(im.size, Image.LANCZOS))
	return im


def com_margem(im: Image.Image, lado: int, margem: int) -> Image.Image:
	fora = Image.new('RGBA', (lado, lado), (0, 0, 0, 0))
	fora.alpha_composite(reduzir(im, lado - 2 * margem), (margem, margem))
	return fora


def splash(quadro: Image.Image, largura: int, altura: int, lado: int) -> Image.Image:
	im = Image.new('RGBA', (largura, altura), (*BEGE, 255))
	im.alpha_composite(reduzir(quadro, lado), ((largura - lado) // 2, (altura - lado) // 2))
	return im.convert('RGB')


def salvar(im: Image.Image, caminho) -> None:
	im.save(caminho, optimize=True)
	print(caminho.relative_to(RAIZ))


if __name__ == '__main__':
	cheio = desenho(2048)
	quadro = cortar(cheio, RAIO)
	circulo = cortar(desenho(2048, redondo=True), 0.5)

	# web
	for lado in (192, 512):
		salvar(reduzir(quadro, lado), APP / f'public/marca/icone-{lado}.png')
	# a área segura do maskable é 80% do lado; com 66/72 dentro de `desenho`, 0.87 dá os mesmos 80%
	salvar(reduzir(desenho(2048, 0.87, redondo=True), 512).convert('RGB'), APP / 'public/marca/icone-maskable-512.png')
	salvar(reduzir(cheio, 180).convert('RGB'), APP / 'public/apple-touch-icon.png')
	reduzir(quadro, 32).save(APP / 'public/favicon.ico', sizes=[(32, 32)])

	# a imagem do link: só o quadro muda, no mesmo lugar. O fundo dele é refeito a partir das bordas (112 e 468),
	# senão a borda suave do quadro novo se somaria à do anterior a cada rodada
	og = Image.open(APP / 'public/marca/og.png').convert('RGBA')
	for y in range(137, 493):
		esq, dir_ = og.getpixel((111, y)), og.getpixel((469, y))
		for x in range(112, 469):
			og.putpixel((x, y), tuple(round(a + (b - a) * (x - 111) / 358) for a, b in zip(esq, dir_)))
	og.alpha_composite(reduzir(quadro, 344), (118, 143))
	salvar(og.convert('RGB'), APP / 'public/marca/og.png')

	# Android: o adaptável tem 108 dp, com 72 à vista; o fundo navy é a cor ic_launcher_background
	frente = desenho(1728, 72 / 108, redondo=True, fundo=False)
	for pasta, lado in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
		mipmap = RES / f'mipmap-{pasta}'
		salvar(com_margem(quadro, lado, round(lado / 48)), mipmap / 'ic_launcher.png')
		salvar(reduzir(circulo, lado), mipmap / 'ic_launcher_round.png')
		salvar(reduzir(frente, lado * 108 // 48), mipmap / 'ic_launcher_foreground.png')
	for caminho in sorted(RES.glob('drawable*/splash.png')):
		largura, altura = Image.open(caminho).size
		lado = round(min(largura, altura) * (0.4 if altura > largura else 0.34))
		salvar(splash(quadro, largura, altura, lado), caminho)

	# iPhone: a splash quadrada é cortada pela altura, e 500 px dela dão uns 40% da largura da tela
	salvar(reduzir(cheio, 1024).convert('RGB'), IOS / 'AppIcon.appiconset/AppIcon-512@2x.png')
	for sufixo in ('', '-1', '-2'):
		salvar(splash(quadro, 2732, 2732, 500), IOS / f'Splash.imageset/splash-2732x2732{sufixo}.png')
