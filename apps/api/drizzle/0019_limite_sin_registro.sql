CREATE TABLE "journal"."record_silence_limit_change" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ranch_id" uuid NOT NULL,
	"previous_days" integer,
	"new_days" integer,
	"changed_by" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "record_silence_limit_change_anterior" CHECK ("journal"."record_silence_limit_change"."previous_days" is null or "journal"."record_silence_limit_change"."previous_days" >= 0),
	CONSTRAINT "record_silence_limit_change_nuevo" CHECK ("journal"."record_silence_limit_change"."new_days" is null or "journal"."record_silence_limit_change"."new_days" >= 0),
	CONSTRAINT "record_silence_limit_change_quien" CHECK (length(btrim("journal"."record_silence_limit_change"."changed_by")) > 0)
);
--> statement-breakpoint
CREATE TABLE "journal"."record_silence_limit" (
	"ranch_id" uuid PRIMARY KEY NOT NULL,
	"days" integer,
	"version" integer NOT NULL,
	"changed_by" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "record_silence_limit_dias" CHECK ("journal"."record_silence_limit"."days" is null or "journal"."record_silence_limit"."days" >= 0),
	CONSTRAINT "record_silence_limit_version" CHECK ("journal"."record_silence_limit"."version" >= 1),
	CONSTRAINT "record_silence_limit_quien" CHECK (length(btrim("journal"."record_silence_limit"."changed_by")) > 0)
);
--> statement-breakpoint
CREATE INDEX "record_silence_limit_change_ranch" ON "journal"."record_silence_limit_change" USING btree ("ranch_id","changed_at");