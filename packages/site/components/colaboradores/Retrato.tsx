/**
 * O slot definitivo da foto.
 *
 * Decide sozinho o que desenhar: a imagem, quando houver arquivo e autorização; o bloco de
 * placeholder, quando não. Mesma caixa, mesma proporção, mesmas classes, mesma posição na
 * árvore — a animação anima o contêiner e nunca o `<img>`, então as faixas da §7.3 seguem
 * calibradas quando a foto real entrar.
 *
 * Quando a DW entregar, o trabalho é preencher `fotoRetrato`, `fotoAlt` e `focoRetrato` em
 * lib/corretores.ts e pôr o arquivo em public/. Nada aqui muda.
 */
export function Retrato({
	foto,
	alt,
	foco,
	iniciais,
	formato = 'retrato',
}: {
	foto: string | null
	alt: string
	/** object-position do recorte */
	foco: string
	iniciais: string
	/**
	 * §3.3 da spec: retrato individual e VERTICAL (2:3), foto conjunta e HORIZONTAL (3:2).
	 * O comentario antigo dizia 4:5 na conjunta, que e vertical e contraria a spec.
	 */
	formato?: 'retrato' | 'conjunto'
}) {
	if (!foto) {
		return (
			// decorativo: o texto alternativo descreveria uma foto que ainda não existe
			<div className="retrato retrato-demo" data-formato={formato} aria-hidden="true">
				<span className="retrato-iniciais">{iniciais}</span>
				<span className="retrato-selo">DEMO</span>
			</div>
		)
	}
	return (
		<div className="retrato" data-formato={formato}>
			{/*
			 * `lazy` porque a página desenha cinco retratos — os dois corretores aparecem na
			 * trilha e de novo nos cartões de contato, mais a foto conjunta — e todos nascem
			 * abaixo da dobra. Sem isso, os cinco disputam banda com a imagem de abertura, que
			 * é a que conta para o LCP no celular.
			 */}
			<img src={foto} alt={alt} style={{ objectPosition: foco }} loading="lazy" decoding="async" />
		</div>
	)
}
