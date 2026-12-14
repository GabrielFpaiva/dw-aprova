/** Os símbolos das lojas, desenhados à mão no tamanho do botão; o nome da loja vai escrito ao lado. */

export function IconeApple({ tamanho = 26 }: { tamanho?: number }) {
	return (
		<svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d="M16.37 12.65c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.23-.02 2.01-1.12 2.76-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.38-.91-2.4-3.66ZM14.1 5.9c.63-.77 1.06-1.83.94-2.9-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.27Z" />
		</svg>
	)
}

export function IconePlay({ tamanho = 24 }: { tamanho?: number }) {
	return (
		<svg width={tamanho} height={tamanho} viewBox="0 0 24 24" aria-hidden="true">
			<path d="M4.2 2.4 13.6 12l-9.4 9.6c-.37-.2-.6-.6-.6-1.07V3.47c0-.47.23-.87.6-1.07Z" fill="#34a853" />
			<path d="m16.8 8.8-3.2 3.2-9.4-9.6c.14-.08.3-.13.47-.14.2 0 .4.04.58.15l11.55 6.39Z" fill="#fbbc04" />
			<path
				d="m16.8 15.2-11.55 6.39c-.18.1-.38.15-.58.15a1 1 0 0 1-.47-.14L13.6 12l3.2 3.2Z"
				fill="#ea4335"
			/>
			<path
				d="M20.4 12c0 .4-.2.76-.55.95l-3.05 1.69-3.2-3.2 3.2-3.2 3.05 1.69c.35.2.55.56.55.95v1.12Z"
				fill="#4285f4"
			/>
		</svg>
	)
}
