CREATE TABLE "usuario" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nome" varchar(120) NOT NULL,
	"email" varchar(160) NOT NULL,
	"papel" varchar(24) NOT NULL,
	"codigo_corretor" varchar(16),
	"ativo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuario_email_unique" UNIQUE("email"),
	CONSTRAINT "usuario_codigo_corretor_unique" UNIQUE("codigo_corretor")
);
--> statement-breakpoint
CREATE INDEX "usuario_papel_idx" ON "usuario" USING btree ("papel");