/**
 * Conteúdo da landing em um lugar só.
 *
 * ATENÇÃO: os itens marcados com DEMO são conteúdo de demonstração e não podem ir ao ar.
 * O que falta da DW está em docs/pendencias-dw-landing.md.
 */

/**
 * Frame `02 · Abertura` do .pen: troca imagem e frase sozinha, sem toque do usuário.
 *
 * A frase descansa quase o dobro do card, e o número não é múltiplo do intervalo da pilha
 * de propósito: em cadência casada as duas trocas caem juntas e a dobra inteira pisca.
 */
export const INTERVALO_CAPA = 7200
export const INTERVALO_IMOVEL = 3800

export const FRASES = [
	'Saia do aluguel',
	'Sua casa começa aqui',
	'Encontre seu apartamento com apoio do governo',
] as const

export const SUBTITULO =
	'Apartamentos do Minha Casa Minha Vida em João Pessoa, com apoio dos programas do governo.'

/** DEMO — banco de imagem. Substituir por fachadas reais de empreendimentos em João Pessoa. */
export const IMAGENS_CAPA = [
	'https://images.unsplash.com/photo-1580216643062-cf460548a66a?w=1800&q=80',
	'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=1800&q=80',
	'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=1800&q=80',
] as const

/** Fonte do vídeo da dobra. Trocar para 'arquivo' quando o mp4 da DW chegar. */
export const VIDEO = {
	fonte: 'youtube' as 'youtube' | 'arquivo',
	youtubeId: '-BkIoFc62fo',
	arquivo: { webm: '/video/dobra.webm', mp4: '/video/dobra.mp4' },
	poster: IMAGENS_CAPA[0],
}

export const NAVEGACAO = [
	// a home entra na lista para ser marcavel: sem ela, a dobra e a unica rota do site
	// onde a navegacao nao diz onde a pessoa esta
	{ rotulo: 'Início', href: '/' },
	{ rotulo: 'Como funciona', href: '/como-funciona' },
	{ rotulo: 'Colaboradores', href: '/colaboradores' },
	{ rotulo: 'Dúvidas', href: '/duvidas' },
] as const

/** DEMO no CRECI — número real pendente. Exibir CRECI é exigência legal em anúncio de imóvel. */
export const CREDENCIAIS = [
	{ termo: 'Credenciada Caixa', detalhe: 'para o Minha Casa Minha Vida' },
	{ termo: 'CRECI-PB 0000-J', detalhe: '' },
] as const

export type Imovel = {
	id: string
	bairro: string
	nome: string
	quartos: number
	area: number
	situacao: string
	parcela: number
	selos: { rotulo: string; tipo: 'obra' | 'ok' }[]
	foto: string
}

/**
 * DEMO — só `jardim-sul` veio do .pen, e mesmo ele precisa de confirmação.
 * Os outros dois foram inventados para dar movimento à pilha.
 * Regra fixa: sempre parcela mensal estimada, nunca preço total.
 */
export const IMOVEIS: Imovel[] = [
	{
		id: 'jardim-sul',
		bairro: 'Mangabeira, João Pessoa',
		nome: 'Residencial Jardim Sul',
		quartos: 2,
		area: 45,
		situacao: 'Entrega em 2027',
		parcela: 620,
		selos: [
			{ rotulo: 'Em obras', tipo: 'obra' },
			{ rotulo: 'Aceita FGTS', tipo: 'ok' },
		],
		foto: 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=760&q=80',
	},
	{
		id: 'parque-valentina',
		bairro: 'Valentina, João Pessoa',
		nome: 'Residencial Parque Valentina',
		quartos: 2,
		area: 42,
		situacao: 'Entrega em 2026',
		parcela: 580,
		selos: [
			{ rotulo: 'Em obras', tipo: 'obra' },
			{ rotulo: 'Aceita FGTS', tipo: 'ok' },
		],
		foto: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=760&q=80',
	},
	{
		id: 'alto-do-cristo',
		bairro: 'Cristo Redentor, João Pessoa',
		nome: 'Residencial Alto do Cristo',
		quartos: 2,
		area: 45,
		situacao: 'Pronto para morar',
		parcela: 640,
		selos: [
			{ rotulo: 'Pronto para morar', tipo: 'ok' },
			{ rotulo: 'Aceita FGTS', tipo: 'ok' },
		],
		foto: 'https://images.unsplash.com/photo-1580216643062-cf460548a66a?w=760&q=80',
	},
]

/** DEMO — número de destino do WhatsApp pendente. */
export const WHATSAPP = 'https://wa.me/5583900000000'

/**
 * Monta o link do WhatsApp preservando o que já estiver na URL.
 *
 * Concatenar `?text=` quebra assim que o número vier com query: `...?ref=ana?text=oi` faz o
 * parser tratar a mensagem inteira como parte do valor de `ref`, então a mensagem não é
 * pré-preenchida E o código de atribuição vai corrompido. A §5 da spec de colaboradores
 * manda preservar o código de atribuição no link, então esse caso é previsto, não hipotético.
 */
export const conversaNoWhatsapp = (destino: string, mensagem: string) => {
	const url = new URL(destino)
	url.searchParams.set('text', mensagem)
	return url.toString()
}

/**
 * Conteúdo de `/como-funciona`.
 *
 * DEMO no `correspondente`: a página afirma credenciamento regulado (Res. CMN 4.935) e a
 * DW ainda não comprovou o contrato. Ver pendência 12. Se o contrato for de um parceiro e
 * não da DW, a frase muda para "trabalhamos com um correspondente" e o passo 1 muda junto.
 *
 * Os detalhes de `atendimento` estão propositalmente sem número: raio do corretor, dias de
 * plantão, endereço e janela do WhatsApp são a pendência 13. Nenhuma frase aqui promete
 * horário que a DW não confirmou.
 */
export const COMO_FUNCIONA = {
	midia: {
		abertura: 'https://images.unsplash.com/photo-1560185008-b033106af5c3?w=2200&q=85',
		modelo: 'https://images.unsplash.com/photo-1494526585095-c41746248156?w=1400&q=85',
		passos: [
			'https://images.unsplash.com/photo-1551836022-d5d88e9218df?w=1400&q=85',
			'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1400&q=85',
			'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=1400&q=85',
		],
	},
	vendemos: [
		'A DW vende apartamentos do Minha Casa Minha Vida em João Pessoa e região.',
		'Os apartamentos são de construtoras parceiras. Quem levanta a obra e entrega a chave é a construtora. Quem acompanha você, do primeiro contato até a assinatura, é a DW.',
	],
	titulos: {
		atendimento: 'Perto de você',
		passos: 'Os três passos',
	},
	atendimento: [
		{
			titulo: 'O corretor vai até você',
			detalhe: 'Ele atende onde for combinado, sem você precisar tirar o dia para isso.',
		},
		{
			titulo: 'Plantão nos empreendimentos',
			detalhe: 'Há corretor no local, para quem prefere ver o apartamento antes de conversar.',
		},
		{
			titulo: 'Escritório',
			detalhe: 'Se preferir vir até nós, o corretor passa o endereço por mensagem.',
		},
		{
			titulo: 'WhatsApp',
			detalhe: 'Dá para começar por mensagem e decidir depois, sem compromisso.',
		},
	],
	correspondente:
		'Além do corretor, a DW é correspondente da Caixa. Na prática, a papelada do seu financiamento é montada e encaminhada aqui mesmo, sem passar por terceiro.',
	passos: [
		{
			titulo: 'Ver se o seu nome passa',
			detalhe:
				'O corretor reúne seus documentos e a DW encaminha para a Caixa analisar. Quem aprova é a Caixa, e a análise dela é que diz quanto você pode financiar.',
		},
		{
			titulo: 'Escolher o apartamento',
			detalhe:
				'Com esse limite em mãos, o corretor mostra o que cabe nele entre os empreendimentos das construtoras parceiras.',
		},
		{
			titulo: 'Assinar na Caixa',
			detalhe: 'A DW acompanha a assinatura do contrato e o que vem depois dela, até a chave.',
		},
	],
	convite: 'Se ficou alguma dúvida, um corretor responde por mensagem, sem compromisso.',
} as const

export const formatarReais = (valor: number) =>
	valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
