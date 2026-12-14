/**
 * O app da DW nas páginas de entrada (task da LP, 14/12): o que ele faz pela pessoa, com uma tela do app para cada
 * coisa. A home e o `/seu-apartamento` usam os mesmos textos e as mesmas telas.
 *
 * As telas são os exports do desenho do app (`design/telas-app`, 390×844), com dado de exemplo do pen.
 */

export type TelaDoApp = { src: string; alt: string }

export const TELAS = {
	explorar: {
		src: '/telas-do-app/explorar.png',
		alt: 'Tela inicial do app: "Olá! Qual será o seu lar?", com a busca por bairro e a lista de apartamentos',
	},
	documentos: {
		src: '/telas-do-app/documentos.png',
		alt: 'Tela de documentos do app: identidade, contracheques e comprovante de residência enviados',
	},
	minhaCompra: {
		src: '/telas-do-app/minha-compra.png',
		alt: 'Tela "Minha compra" do app: o imóvel escolhido, o corretor e em que etapa está a compra',
	},
	preAprovacao: {
		src: '/telas-do-app/pre-aprovacao.png',
		alt: 'Tela do app com o aviso "Pré-aprovação concluída!"',
	},
} satisfies Record<string, TelaDoApp>

export const APP = {
	botao: 'Baixar o app grátis',
	botaoCurto: 'Baixar o app',
	titulo: { forte: 'Sua compra inteira', suave: 'no seu celular' },
	frase: 'O app da DW é grátis e fácil de usar. E um corretor acompanha você em cada passo.',
	itens: [
		{
			titulo: 'Veja os apartamentos',
			texto: 'Fotos, bairro e tamanho de cada imóvel da DW, na palma da mão.',
			tela: TELAS.explorar,
		},
		{
			titulo: 'Mande os documentos pela câmera',
			texto: 'Tire a foto do RG e dos contracheques ali mesmo, sem sair de casa.',
			tela: TELAS.documentos,
		},
		{
			titulo: 'Saiba em que etapa está',
			texto: 'Do interesse à análise do financiamento: você vê o que já foi feito e o que falta.',
			tela: TELAS.minhaCompra,
		},
	],
} as const
