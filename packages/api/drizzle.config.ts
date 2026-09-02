import { defineConfig } from 'drizzle-kit'

export default defineConfig({
	dialect: 'postgresql',
	schema: './src/shared/db/drizzle/schema/index.ts',
	out: './src/shared/db/drizzle/migrations',
	dbCredentials: {
		url: process.env.DATABASE_URL ?? 'postgres://dwaprova:dwaprova@localhost:5437/dwaprova',
	},
})
