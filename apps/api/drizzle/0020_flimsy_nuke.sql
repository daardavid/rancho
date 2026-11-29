ALTER TABLE "herd"."animal" DROP CONSTRAINT "animal_salida_coherente";--> statement-breakpoint
ALTER TABLE "herd"."animal" ADD COLUMN "exit_death_cause" text;--> statement-breakpoint
ALTER TABLE "herd"."animal" ADD COLUMN "exit_death_cause_unknown" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "herd"."animal_exit_correction" ADD COLUMN "previous_death_cause" text;--> statement-breakpoint
ALTER TABLE "herd"."animal_exit_correction" ADD COLUMN "previous_death_cause_unknown" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "herd"."animal" ADD CONSTRAINT "animal_causa_muerte_presente" CHECK ("herd"."animal"."exit_death_cause" is null or length(btrim("herd"."animal"."exit_death_cause")) > 0);--> statement-breakpoint
ALTER TABLE "herd"."animal" ADD CONSTRAINT "animal_causa_muerte_coherente" CHECK (("herd"."animal"."exit_death_cause" is null or "herd"."animal"."exit_death_cause_unknown" = false)
        and ("herd"."animal"."exit_reason" = 'death' or ("herd"."animal"."exit_death_cause" is null and "herd"."animal"."exit_death_cause_unknown" = false)));--> statement-breakpoint
ALTER TABLE "herd"."animal" ADD CONSTRAINT "animal_salida_coherente" CHECK ((
        "herd"."animal"."active" = true
        and "herd"."animal"."exit_reason" is null
        and "herd"."animal"."exit_known_on" is null
        and "herd"."animal"."exit_note" is null
        and "herd"."animal"."exit_evidence_id" is null
        and "herd"."animal"."exit_death_cause" is null
        and "herd"."animal"."exit_death_cause_unknown" = false
      ) or (
        "herd"."animal"."active" = false
        and "herd"."animal"."exit_reason" is not null
        and "herd"."animal"."exit_known_on" is not null
      ));--> statement-breakpoint
ALTER TABLE "herd"."animal_exit_correction" ADD CONSTRAINT "animal_exit_correction_causa" CHECK (("herd"."animal_exit_correction"."previous_death_cause" is null or length(btrim("herd"."animal_exit_correction"."previous_death_cause")) > 0)
        and ("herd"."animal_exit_correction"."previous_death_cause" is null or "herd"."animal_exit_correction"."previous_death_cause_unknown" = false)
        and ("herd"."animal_exit_correction"."previous_reason" = 'death' or ("herd"."animal_exit_correction"."previous_death_cause" is null and "herd"."animal_exit_correction"."previous_death_cause_unknown" = false)));