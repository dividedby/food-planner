CREATE TABLE `changes` (
	`id` integer PRIMARY KEY NOT NULL,
	`recipe_id` integer,
	`night_date` text,
	`note` text,
	`edit` text,
	`verdict` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`night_date`) REFERENCES `nights`(`date`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "changes_verdict" CHECK("changes"."verdict" IN ('keep','not-again')),
	CONSTRAINT "changes_says_something" CHECK("changes"."note" IS NOT NULL OR "changes"."edit" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX `changes_recipe` ON `changes` (`recipe_id`);--> statement-breakpoint
CREATE TABLE `claude_calls` (
	`id` integer PRIMARY KEY NOT NULL,
	`at` integer NOT NULL,
	`job` text NOT NULL,
	`model` text NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`cost_micros` integer NOT NULL,
	CONSTRAINT "claude_calls_cost" CHECK("claude_calls"."cost_micros" >= 0)
);
--> statement-breakpoint
CREATE INDEX `claude_calls_at` ON `claude_calls` (`at`);--> statement-breakpoint
CREATE TABLE `food_rules` (
	`id` integer PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`food` text NOT NULL,
	CONSTRAINT "food_rules_kind" CHECK("food_rules"."kind" IN ('allergy','avoid'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `food_rules_food_unique` ON `food_rules` (`food`);--> statement-breakpoint
CREATE TABLE `gear` (
	`key` text PRIMARY KEY NOT NULL,
	`use` text NOT NULL,
	CONSTRAINT "gear_use" CHECK("gear"."use" IN ('a-lot','sometimes','ask-first','dont-have'))
);
--> statement-breakpoint
CREATE TABLE `household` (
	`id` integer PRIMARY KEY NOT NULL,
	`servings` integer,
	`dinner_time` text,
	`allergies_answered_at` integer,
	CONSTRAINT "household_one_row" CHECK("household"."id" = 1),
	CONSTRAINT "household_servings" CHECK("household"."servings" > 0),
	CONSTRAINT "household_dinner_time" CHECK("household"."dinner_time" GLOB '[0-2][0-9]:[0-5][0-9]' AND "household"."dinner_time" < '24:00')
);
--> statement-breakpoint
CREATE TABLE `kitchen_items` (
	`id` integer PRIMARY KEY NOT NULL,
	`place` text NOT NULL,
	`name` text NOT NULL,
	`level` text,
	`use_by` text,
	`use_by_set_by_hand` integer DEFAULT false NOT NULL,
	`frozen_quantity` real,
	`frozen_unit` text,
	`frozen_on` text,
	CONSTRAINT "kitchen_items_place" CHECK("kitchen_items"."place" IN ('fridge','pantry','freezer')),
	CONSTRAINT "kitchen_items_level" CHECK("kitchen_items"."level" IN ('have','low','out')),
	CONSTRAINT "kitchen_items_use_by" CHECK("kitchen_items"."use_by" IS date("kitchen_items"."use_by")),
	CONSTRAINT "kitchen_items_frozen_on" CHECK("kitchen_items"."frozen_on" IS date("kitchen_items"."frozen_on")),
	CONSTRAINT "kitchen_items_shape" CHECK(CASE WHEN "kitchen_items"."place" = 'freezer' THEN "kitchen_items"."level" IS NULL AND "kitchen_items"."use_by" IS NULL AND "kitchen_items"."frozen_quantity" IS NOT NULL AND "kitchen_items"."frozen_quantity" > 0 AND "kitchen_items"."frozen_on" IS NOT NULL ELSE "kitchen_items"."level" IS NOT NULL AND "kitchen_items"."frozen_quantity" IS NULL AND "kitchen_items"."frozen_unit" IS NULL AND "kitchen_items"."frozen_on" IS NULL END)
);
--> statement-breakpoint
CREATE INDEX `kitchen_items_place_idx` ON `kitchen_items` (`place`);--> statement-breakpoint
CREATE TABLE `list_lines` (
	`id` integer PRIMARY KEY NOT NULL,
	`night_date` text,
	`name` text NOT NULL,
	`amount` text,
	`checked_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`night_date`) REFERENCES `nights`(`date`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "list_lines_dinner_lines_are_checked" CHECK("list_lines"."night_date" IS NULL OR "list_lines"."checked_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `list_lines_night_name` ON `list_lines` (`night_date`,`name`) WHERE "list_lines"."night_date" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `nights` (
	`date` text PRIMARY KEY NOT NULL,
	`planned_kind` text,
	`planned_recipe_id` integer,
	`planned_title` text,
	`locked` integer DEFAULT false NOT NULL,
	`actual_kind` text,
	`actual_recipe_id` integer,
	`actual_title` text,
	`actual_sticker` text,
	`actual_meal` text,
	`displaced` text,
	`rating` text,
	`ease` text,
	`took_minutes` integer,
	`notes` text,
	`list_cleared` integer DEFAULT false NOT NULL,
	`badge` text,
	FOREIGN KEY (`planned_recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`actual_recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "nights_date" CHECK("nights"."date" IS date("nights"."date")),
	CONSTRAINT "nights_planned_kind" CHECK("nights"."planned_kind" IN ('dinner','leftovers','eating-out')),
	CONSTRAINT "nights_planned" CHECK(CASE WHEN "nights"."planned_kind" IS NULL THEN "nights"."planned_recipe_id" IS NULL AND "nights"."planned_title" IS NULL WHEN "nights"."planned_kind" = 'dinner' THEN "nights"."planned_title" IS NOT NULL ELSE 1 END),
	CONSTRAINT "nights_actual_kind" CHECK("nights"."actual_kind" IN ('made-it','something-else','ate-out','leftovers')),
	CONSTRAINT "nights_actual" CHECK("nights"."actual_kind" IS NOT NULL OR ("nights"."actual_recipe_id" IS NULL AND "nights"."actual_title" IS NULL AND "nights"."actual_meal" IS NULL)),
	CONSTRAINT "nights_displaced" CHECK("nights"."displaced" IN ('moved','dropped')),
	CONSTRAINT "nights_rating" CHECK("nights"."rating" IN ('not-again','okay','good','loved')),
	CONSTRAINT "nights_ease" CHECK("nights"."ease" IN ('easier','as-promised','harder')),
	CONSTRAINT "nights_took_minutes" CHECK("nights"."took_minutes" > 0)
);
--> statement-breakpoint
CREATE INDEX `nights_planned_recipe` ON `nights` (`planned_recipe_id`);--> statement-breakpoint
CREATE INDEX `nights_actual_recipe` ON `nights` (`actual_recipe_id`);--> statement-breakpoint
CREATE TABLE `recipes` (
	`id` integer PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`kind` text DEFAULT 'full' NOT NULL,
	`source_id` integer,
	`source_detail` text,
	`url` text,
	`sticker` text,
	`sticker_missing` integer DEFAULT false NOT NULL,
	`photo` text,
	`original` text NOT NULL,
	`last_line_id` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recipes_url` ON `recipes` (`url`) WHERE "recipes"."url" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `sources` (
	`id` integer PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sources_kind_name` ON `sources` (`kind`,`name`);