-- Padre externo: nombre y nota en la filiación, no una ficha del hato.
-- Las filas ya guardadas no traen ese texto, así que siguen cumpliendo
-- «desconocido sin id» y «visto o inferido con id».
ALTER TABLE "herd"."parentage_record" DROP CONSTRAINT "parentage_sire_unknown_id";--> statement-breakpoint
ALTER TABLE "herd"."parentage_correction" ADD COLUMN "previous_sire_external_name" text;--> statement-breakpoint
ALTER TABLE "herd"."parentage_correction" ADD COLUMN "previous_sire_external_note" text;--> statement-breakpoint
ALTER TABLE "herd"."parentage_record" ADD COLUMN "sire_external_name" text;--> statement-breakpoint
ALTER TABLE "herd"."parentage_record" ADD COLUMN "sire_external_note" text;--> statement-breakpoint
ALTER TABLE "herd"."parentage_correction" ADD CONSTRAINT "parentage_correction_sire_external_presente" CHECK (("herd"."parentage_correction"."previous_sire_external_name" is null or length(btrim("herd"."parentage_correction"."previous_sire_external_name")) > 0)
        and ("herd"."parentage_correction"."previous_sire_external_note" is null or length(btrim("herd"."parentage_correction"."previous_sire_external_note")) > 0)
        and ("herd"."parentage_correction"."previous_sire_external_note" is null or "herd"."parentage_correction"."previous_sire_external_name" is not null));--> statement-breakpoint
ALTER TABLE "herd"."parentage_record" ADD CONSTRAINT "parentage_sire_identity" CHECK ((
        ("herd"."parentage_record"."sire_certainty" = 'unknown') = ("herd"."parentage_record"."sire_id" is null and "herd"."parentage_record"."sire_external_name" is null)
      )
      and ("herd"."parentage_record"."sire_id" is null or "herd"."parentage_record"."sire_external_name" is null)
      and ("herd"."parentage_record"."sire_external_note" is null or "herd"."parentage_record"."sire_external_name" is not null)
      and ("herd"."parentage_record"."sire_external_name" is null or length(btrim("herd"."parentage_record"."sire_external_name")) > 0)
      and ("herd"."parentage_record"."sire_external_note" is null or length(btrim("herd"."parentage_record"."sire_external_note")) > 0)
      and ("herd"."parentage_record"."sire_reason" is distinct from 'unico_toro' or "herd"."parentage_record"."sire_id" is not null));
