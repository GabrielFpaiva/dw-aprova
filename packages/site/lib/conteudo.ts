/**
 * Conteúdo da landing em um lugar só.
 *
 * ATENÇÃO: os itens marcados com DEMO são conteúdo de demonstração e não podem ir ao ar.
 * O que falta da DW está em docs/pendencias-dw-landing.md.
 */

/**
 * Frame `02 · Abertura` do .pen: troca imagem e frase sozinha, sem toque do usuário.
 *
 * A frase é o texto que a pessoa está lendo, então descansa bastante antes de trocar.
 */
export const INTERVALO_CAPA = 7200

/**
 * Velocidade do carrossel de empreendimentos, em px/s. Devagar o bastante para ler o nome do
 * card enquanto ele passa: a faixa é vitrine, não letreiro.
 */
export const VELOCIDADE_CARROSSEL = 32

export const FRASES = [
	'Pensamos em sua casa, sua vida',
	'Sua casa começa aqui',
	'Encontre seu apartamento com apoio do governo',
] as const

export const SUBTITULO =
	'Apartamentos do Minha Casa Minha Vida em João Pessoa, com apoio dos programas do governo.'

/**
 * Fotos reais dos empreendimentos da BSN, a construtora parceira.
 *
 * Aparecem só quando o vídeo não roda — tela estreita, `prefers-reduced-motion`, economia de
 * dados. Duas delas também estão no vídeo, o que é de propósito: são as melhores fotos do
 * lote, e ninguém vê as duas mídias ao mesmo tempo. Quem atravessa de uma para a outra
 * girando o celular pode reencontrar a mesma foto — é o preço de não gastar foto fraca aqui.
 */
export const IMAGENS_CAPA = [
	'/empreendimentos/capa-piscina-e-blocos.jpg',
	'/empreendimentos/capa-pergolado-e-fachada.jpg',
	'/empreendimentos/capa-playground-e-fachada.jpg',
] as const

/**
 * Vídeo da dobra: 19 segundos das fotos da BSN, mudo e em loop.
 *
 * O poster é um quadro do próprio vídeo, e não a primeira imagem da capa: o `<video>` mostra
 * o poster até o primeiro quadro chegar, então usar outra foto faz a dobra piscar duas vezes
 * na abertura.
 */
export const VIDEO = {
	arquivo: { webm: '/video/dobra.webm', mp4: '/video/dobra.mp4' },
	poster: '/video/dobra-poster.jpg',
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

/**
 * Um card do carrossel. Vem da vitrine da API (`lib/vitrine.ts`, task 74) ou, quando ela não tem
 * nada, do `IMOVEIS` abaixo. A vitrine não tem parcela nem situação da obra: aí são `null` e o card
 * não as mostra — nunca preço total no lugar da parcela.
 */
export type Imovel = {
	id: string
	/** Bairro e cidade: "Mangabeira, João Pessoa". */
	bairro: string
	nome: string
	/** Quartos e metragem, "2 quartos, 45 m²"; `null` quando não há unidade disponível. */
	detalhe: string | null
	situacao: string | null
	/** Parcela mensal estimada, nunca preço total. */
	parcela: number | null
	selos: { rotulo: string; tipo: 'obra' | 'ok' }[]
	/** Caminho em `public/` ou URL pública do bucket `empreendimentos`. */
	foto: string
}

/**
 * DEMO E NÃO PODE IR AO AR. As fotos são empreendimentos reais da BSN, mas o nome, o bairro,
 * a metragem e a parcela de todos os três são inventados — só `jardim-sul` veio do .pen, e
 * mesmo ele precisa de confirmação. Foto de banco de imagem se denunciava sozinha; foto real
 * sob nome inventado, não: publicar assim é anunciar um imóvel que não existe.
 * Regra fixa: sempre parcela mensal estimada, nunca preço total.
 */
export const IMOVEIS: Imovel[] = [
	{
		id: 'jardim-sul',
		bairro: 'Mangabeira, João Pessoa',
		nome: 'Residencial Jardim Sul',
		detalhe: '2 quartos, 45 m²',
		situacao: 'Entrega em 2027',
		parcela: 620,
		selos: [
			{ rotulo: 'Em obras', tipo: 'obra' },
			{ rotulo: 'Aceita FGTS', tipo: 'ok' },
		],
		foto: '/empreendimentos/imovel-vista-aerea-blocos.jpg',
	},
	{
		id: 'parque-valentina',
		bairro: 'Valentina, João Pessoa',
		nome: 'Residencial Parque Valentina',
		detalhe: '2 quartos, 42 m²',
		situacao: 'Entrega em 2026',
		parcela: 580,
		selos: [
			{ rotulo: 'Em obras', tipo: 'obra' },
			{ rotulo: 'Aceita FGTS', tipo: 'ok' },
		],
		// a foto antiga mostra a marca de uma construtora legível; o site nunca nomeia construtora
		foto: '/empreendimentos/imovel-fachada-topo.jpg',
	},
	{
		id: 'alto-do-cristo',
		bairro: 'Cristo Redentor, João Pessoa',
		nome: 'Residencial Alto do Cristo',
		detalhe: '2 quartos, 45 m²',
		situacao: 'Pronto para morar',
		parcela: 640,
		selos: [
			{ rotulo: 'Pronto para morar', tipo: 'ok' },
			{ rotulo: 'Aceita FGTS', tipo: 'ok' },
		],
		foto: '/empreendimentos/imovel-vista-aerea-estrutura.jpg',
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

/** O card do imóvel abre a conversa já dizendo de qual empreendimento a pessoa veio. */
export const conversaSobreImovel = (imovel: Imovel) =>
	conversaNoWhatsapp(
		WHATSAPP,
		`Olá! Tenho interesse no ${imovel.nome}, em ${imovel.bairro}. Pode me contar mais?`,
	)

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
	// Fotos reais da BSN, todas de área comum pronta. Os quatro interiores do lote são o
	// mesmo apartamento vazio e sem acabamento — num deles aparece o sifão sob a pia — e
	// ficaram de fora inteiros. Os três passos usam só fotos horizontais: o cartão é uma
	// faixa larga e baixa, e foto vertical cortada nela perde justamente o assunto.
	midia: {
		abertura: '/empreendimentos/como-funciona-abertura.jpg',
		modelo: '/empreendimentos/como-funciona-modelo.jpg',
		passos: [
			'/empreendimentos/passo-redario-e-playground.jpg',
			'/empreendimentos/passo-espaco-gourmet.jpg',
			'/empreendimentos/passo-academia.jpg',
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
