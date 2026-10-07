/**
 * Os corretores da DW e a calibragem da narrativa de /colaboradores.
 *
 * ATENÇÃO: só os nomes são reais. Cargo, CRECI, frase, história e número de WhatsApp são
 * DEMO e estão marcados NO VALOR, não em comentário — comentário não aparece na tela quando
 * alguém esquece de trocar. A §14 da spec lista tudo como bloqueio de publicação.
 *
 * Nenhuma foto de pessoa entra aqui sem autorização de uso de imagem assinada por quem
 * aparece nela. Enquanto não houver, `fotoRetrato` é null e o Retrato desenha o placeholder.
 */
import { conversaNoWhatsapp } from '@/lib/conteudo'

export type Corretor = {
	slug: 'diego-sitonio' | 'william-honorio'
	nome: string
	primeiroNome: string
	iniciais: string
	cargo: string
	creci: string
	frase: string
	historia: string
	/** null enquanto não houver foto com autorização assinada */
	fotoRetrato: string | null
	fotoAlt: string
	/** object-position do recorte. É o único ajuste que sobra quando a foto real chega. */
	focoRetrato: string
	whatsapp: string
	instagram?: string
}

export const CORRETORES: Corretor[] = [
	{
		slug: 'diego-sitonio',
		nome: 'Diego Sitonio',
		primeiroNome: 'Diego',
		iniciais: 'DS',
		cargo: 'Especialista em Investimentos Imobiliários',
		creci: 'CRECI 9062 F',
		frase: 'Mais de 15 anos transformando oportunidades em conquistas.',
		historia:
			'Com mais de 15 anos no mercado imobiliário de João Pessoa, Diego especializou-se em investimentos, alto padrão, flats e viabilidade imobiliária. Sua expertise garante segurança e as melhores oportunidades para cada cliente. Na DW, continua atuando neste segmento enquanto expande sua atuação para novos mercados.',
		fotoRetrato: '/corretores/diego-sitonio.jpeg',
		fotoAlt: 'Diego Sitonio, corretor da DW Imóveis JP',
		focoRetrato: '50% 35%',
		whatsapp: 'https://wa.me/5583900000000',
	},
	{
		slug: 'william-honorio',
		nome: 'William Honorio',
		primeiroNome: 'William',
		iniciais: 'WH',
		cargo: 'Especialista em Oportunidades Imobiliárias',
		creci: 'CRECI 8278',
		frase: 'Encontrando possibilidades onde outros veem desafios.',
		historia:
			'William traz mais de 14 anos de experiência em mercado de alto padrão, investimentos, flats e viabilidade imobiliária. É construtor especializado no programa Minha Casa Minha Vida, com experiência em projetos de 12 a 20 unidades habitacionais. Seu olhar aguçado identifica oportunidades que agregam valor real. Na DW, une seu conhecimento à visão de expansão estratégica, especialmente na Zona Sul.',
		fotoRetrato: '/corretores/william-honorio.jpeg',
		fotoAlt: 'William Honorio, corretor da DW Imóveis JP',
		// a foto é 9:16 e a moldura 2:3: o pen (L04) corta pelo meio, e o rosto continua inteiro
		focoRetrato: '50% 50%',
		whatsapp: 'https://wa.me/5583900000000',
	},
]

/** A foto dos dois juntos, cena 4. Mesmo bloqueio de autorização. */
export const FOTO_CONJUNTA = {
	foto: null as string | null,
	alt: 'Diego Sitonio e William Honorio juntos',
	foco: '50% 40%',
	iniciais: 'DW',
}

/**
 * Redário e jardim de um empreendimento, sob o scrim do cabeçalho.
 *
 * A página fala de pessoas e o lote tem fotos boas de operários, mas são pessoas
 * identificáveis e não temos autorização de uso de imagem — mesmo motivo pelo qual a
 * `FOTO_CONJUNTA` do Diego e do William continua nula. Até lá, o fundo é o empreendimento.
 *
 * A foto da piscina infantil seria mais bonita aqui e foi descartada por outro motivo: as
 * boias trazem "BSN" e "Porto Resort" legíveis. O site não nomeia construtora em lugar
 * nenhum — há teste que proíbe no texto — e uma marca legível no fundo fura a mesma regra.
 */
export const MIDIA_COLABORADORES = '/empreendimentos/colaboradores-redario.jpg'

/** Capa, §5. */
export const ABERTURA_COLABORADORES = {
	kicker: 'Colaboradores',
	titulo: 'Dois caminhos. Um mesmo propósito.',
	frase: 'Por trás de cada conquista, existem pessoas que escutam.',
}

/** A trilha: o titulo da secao que carrega os marcos. */
export const TRILHA = {
	kicker: 'A trilha',
	titulo: 'De onde cada um veio até a chave na sua mão',
}

/** Cena 4, §5. */
export const MANIFESTO = {
	titulo: ['Histórias diferentes.', 'O mesmo compromisso: ajudar você a conquistar seu imóvel.'],
	apoio:
		'Diego entende o seu momento. William encontra as possibilidades. Juntos, eles acompanham você até a chave.',
}

/** Cenas 5 e 6, §5. */
export const CONVITE_COLABORADORES = {
	tituloPerfis: 'Quem vai acompanhar você?',
}

/** A mensagem aprovada na §5. Mudar exige nova aprovação da DW. */
export const mensagemPara = (primeiroNome: string) =>
	`Olá, ${primeiroNome}. Vim pelo site da DW Imóveis JP e gostaria de saber mais sobre os imóveis.`

export const conversaCom = (corretor: Corretor) =>
	conversaNoWhatsapp(corretor.whatsapp, mensagemPara(corretor.primeiroNome))

/**
 * Faixas de progresso da §7.3, em fração de 0 a 1.
 *
 * Ficam aqui, e não espalhadas em `calc()` pelo CSS, para que a calibragem seja um lugar só.
 * Elas medem a caixa do retrato, não o conteúdo da foto — por isso continuam válidas quando
 * a imagem real substituir o placeholder.
 */
export const FAIXAS = {
	abertura: [0, 0.12],
	diego: [0.12, 0.36],
	transicao: [0.36, 0.44],
	william: [0.44, 0.68],
	encontro: [0.68, 0.82],
	casa: [0.82, 1],
} as const
