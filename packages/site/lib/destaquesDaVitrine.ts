import type { Imovel } from './conteudo'

// Curadoria da landing: o catálogo completo continua disponível no app.
const DESTAQUES = [
	'e24c50f1-9750-444e-8936-0970657f7fbd', // Cidade Jardim
	'62f46ec9-361e-49cd-9c0e-a5674a8303d9', // Porto Resort
	'39f6191f-4751-4af6-8755-032b2681b098', // Vila Real
]

export function destaquesDaVitrine(imoveis: Imovel[]): Imovel[] {
	const escolhidos = DESTAQUES.flatMap(id => imoveis.find(i => i.id === id) ?? [])
	const ids = new Set(escolhidos.map(i => i.id))
	return [...escolhidos, ...imoveis.filter(i => !ids.has(i.id))].slice(0, 3)
}
