import type { Endereco } from '../api/tipos'

const limpo = (texto: string | undefined) => texto?.trim() ?? ''

/**
 * O endereço numa linha, "Rua, número – bairro, cidade/UF", pulando o que falta: o cadastro pode ser parcial (commit
 * `a461dbf4`; em 24/11 os empreendimentos de produção tinham só o bairro). Número sem rua e UF sem cidade não
 * aparecem sozinhos. `null` quando não sobra nada.
 */
export function enderecoCompleto(endereco: Endereco): string | null {
	const logradouro = limpo(endereco.logradouro)
	const numero = limpo(endereco.numero)
	const cidade = limpo(endereco.cidade)
	const uf = limpo(endereco.uf)
	const rua = logradouro && (numero ? `${logradouro}, ${numero}` : logradouro)
	const municipio = cidade && (uf ? `${cidade}/${uf}` : cidade)
	const regiao = [limpo(endereco.bairro), municipio].filter(Boolean).join(', ')
	return [rua, regiao].filter(Boolean).join(' – ') || null
}

/** A busca do Google Maps pelo nome e endereço: abre o app de mapas no celular. */
export const linkDoMapa = (nome: string, endereco: string) =>
	`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${nome}, ${endereco}`)}`
