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
		cargo: 'DEMO — cargo pendente da DW',
		creci: 'DEMO — CRECI pendente',
		frase: 'DEMO — frase pessoal pendente da DW.',
		historia:
			'DEMO — história pendente da DW. A spec pede de 45 a 70 palavras, escritas a partir de três a cinco fatos que a própria pessoa confirme. Nada aqui pode ser inventado: biografia inventada de corretor é informação falsa publicada em nome da empresa.',
		fotoRetrato: null,
		fotoAlt: 'Diego Sitonio, corretor da DW Imóveis JP',
		focoRetrato: '50% 35%',
		whatsapp: 'https://wa.me/5583900000000',
	},
	{
		slug: 'william-honorio',
		nome: 'William Honorio',
		primeiroNome: 'William',
		iniciais: 'WH',
		cargo: 'DEMO — cargo pendente da DW',
		creci: 'DEMO — CRECI pendente',
		frase: 'DEMO — frase pessoal pendente da DW.',
		historia:
			'DEMO — história pendente da DW. A spec pede de 45 a 70 palavras, escritas a partir de três a cinco fatos que a própria pessoa confirme. O tempo visual e a quantidade de conteúdo dos dois têm de ser equivalentes: nenhum perfil pode parecer o principal.',
		fotoRetrato: null,
		fotoAlt: 'William Honorio, corretor da DW Imóveis JP',
		focoRetrato: '50% 35%',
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
	convite: 'Role para percorrer',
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
