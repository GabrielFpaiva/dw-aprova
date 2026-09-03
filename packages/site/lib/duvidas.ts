/**
 * Perguntas frequentes de docs/spec-duvidas.md §5.2.
 *
 * ATENÇÃO: a DW ainda não validou estas respostas, e elas afirmam coisas comerciais e
 * operacionais — se o atendimento inicial é gratuito, o que o FGTS permite, o que a análise
 * exige. Enquanto a §15 da spec estiver aberta, NEXT_PUBLIC_INDEXAR fica desligado.
 *
 * Regra editorial da §10, que vale para qualquer resposta nova: nada de prometer aprovação,
 * compra sem entrada, valor de subsídio, faixa de renda ou prazo.
 */
export type DuvidaFrequente = {
	id: string
	pergunta: string
	resposta: string
}

export const DUVIDAS: DuvidaFrequente[] = [
	{
		id: 'entrada',
		pergunta: 'Preciso dar entrada para comprar meu imóvel?',
		resposta:
			'Depende da sua renda, do imóvel escolhido e das condições do financiamento. Benefícios e recursos como o FGTS podem ajudar na composição, mas não é correto prometer compra sem entrada para todas as pessoas. Um corretor pode avaliar o seu caso e explicar as possibilidades.',
	},
	{
		id: 'fgts',
		pergunta: 'Posso usar meu FGTS?',
		resposta:
			'Em muitos casos, o FGTS pode ser usado na compra do imóvel, desde que o comprador e a operação atendam às regras aplicáveis. A equipe verifica sua situação e orienta quais documentos serão necessários.',
	},
	{
		id: 'negativado',
		pergunta: 'Quem está com o nome negativado pode financiar?',
		resposta:
			'Restrições no CPF podem dificultar a aprovação do financiamento. Como cada situação é diferente, o melhor caminho é conversar com um corretor para entender o que precisa ser regularizado antes de seguir.',
	},
	{
		id: 'mcmv',
		pergunta: 'Como sei se posso participar do Minha Casa Minha Vida?',
		resposta:
			'O enquadramento depende de critérios como renda familiar, situação do comprador e características do imóvel. A equipe faz uma avaliação inicial e explica quais possibilidades fazem sentido para o seu perfil.',
	},
	{
		id: 'renda',
		pergunta: 'Qual renda preciso ter?',
		resposta:
			'Não existe um único valor que sirva para todos. A renda necessária varia conforme o imóvel, a composição familiar, o financiamento e as condições disponíveis. É possível fazer uma análise inicial antes de escolher o imóvel.',
	},
	{
		id: 'compor-renda',
		pergunta: 'Posso juntar minha renda com a de outra pessoa?',
		resposta:
			'Dependendo das regras da operação, pode ser possível compor renda com outra pessoa. O corretor deve confirmar quem pode participar e quais documentos serão exigidos no seu caso.',
	},
	{
		id: 'documentos',
		pergunta: 'Quais documentos preciso apresentar?',
		resposta:
			'Normalmente são solicitados documentos de identificação, comprovantes de renda, residência e informações sobre estado civil. A lista exata varia conforme o perfil do comprador e a etapa da análise. A equipe envia a relação correta antes de você separar os documentos.',
	},
	{
		id: 'prazo',
		pergunta: 'Quanto tempo demora a análise?',
		resposta:
			'O prazo varia conforme a documentação, a instituição responsável e a situação de cada cliente. A equipe acompanha o processo e informa quando houver alguma pendência ou atualização.',
	},
	{
		id: 'custo',
		pergunta: 'O atendimento da DW tem algum custo?',
		resposta:
			'O atendimento e a orientação inicial da DW não têm custo para o cliente. Antes de avançar, a equipe também deve explicar com clareza os custos que podem fazer parte da compra do imóvel.',
	},
	{
		id: 'escolher-imovel',
		pergunta: 'Já preciso escolher um imóvel para falar com vocês?',
		resposta:
			'Não. Você pode começar entendendo sua situação e as possibilidades disponíveis. Depois da avaliação inicial, a equipe ajuda a encontrar imóveis compatíveis com o seu momento e sua renda.',
	},
]

/** DEMO — mesma origem das imagens de /como-funciona. Trocar por foto real da DW. */
export const MIDIA_DUVIDAS = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=2200&q=85'

/** Cabeçalho da página, §4 da spec. */
export const TOPO_DUVIDAS = {
	eyebrow: 'Dúvidas frequentes',
	titulo: 'Comprar seu imóvel pode ser mais simples.',
	apoio:
		'Reunimos as respostas das perguntas que mais recebemos. Se a sua situação for diferente, fale com a nossa equipe — cada caso precisa ser avaliado com cuidado.',
}

/** CTA final, §6 da spec. A mensagem é a aprovada; mudar exige nova aprovação da DW. */
export const CONVITE_DUVIDAS = {
	titulo: 'Ainda ficou com alguma dúvida?',
	texto: 'Conte sua situação para a nossa equipe. A gente explica o próximo passo sem complicação.',
	acao: 'Tirar dúvida no WhatsApp',
	mensagem:
		'Olá! Vim pela página de dúvidas da DW Imóveis JP e gostaria de entender melhor como funciona a compra do meu imóvel.',
}
